use std::collections::BTreeMap;

use crate::{Transform2d, ViewError, shared_draws::next_id};

/// Identifies a node in the scene tree that created it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct SceneNodeId(u64);

struct Node {
    parent: Option<SceneNodeId>,
    local: Transform2d,
}

/// A GPU-independent hierarchy of affine poses under an implicit identity root.
///
/// Parents are assigned on insertion. Poses can change throughout the tree's
/// lifetime. Use the resulting world transforms to position view placements.
///
/// ```
/// use degu_gfx::{SceneTree2d, Transform2d, ViewError};
///
/// let mut tree = SceneTree2d::new();
/// let quarter_turn = Transform2d::from_columns([[0.0, 1.0], [-1.0, 0.0], [3.0, 4.0]]);
/// let parent = tree.add_node(quarter_turn, None)?;
/// let child = tree.add_node(Transform2d::from_translation([2.0, 0.0]), Some(parent))?;
/// assert_eq!(tree.world_transform(child)?.transform_point([0.0, 0.0]), [3.0, 6.0]);
/// # Ok::<(), ViewError>(())
/// ```
#[derive(Default)]
pub struct SceneTree2d {
    nodes: BTreeMap<SceneNodeId, Node>,
}

impl SceneTree2d {
    /// Create an empty tree.
    pub fn new() -> Self {
        Self::default()
    }

    /// Add a node under an existing parent, or under the implicit root with `None`.
    ///
    /// A foreign parent or non-finite local pose is rejected before insertion.
    pub fn add_node(
        &mut self,
        local: Transform2d,
        parent: Option<SceneNodeId>,
    ) -> Result<SceneNodeId, ViewError> {
        if let Some(parent) = parent {
            self.node(parent)?;
        }
        if !local.is_finite() {
            return Err(ViewError::InvalidTransform2d);
        }
        let id = SceneNodeId(next_id()?);
        self.nodes.insert(id, Node { parent, local });
        Ok(id)
    }

    /// Set a node's local pose relative to its parent.
    ///
    /// A foreign node or non-finite local pose is rejected before mutation.
    pub fn set_local_transform(
        &mut self,
        id: SceneNodeId,
        local: Transform2d,
    ) -> Result<(), ViewError> {
        let node = self
            .nodes
            .get_mut(&id)
            .ok_or(ViewError::InvalidSceneNodeId)?;
        if !local.is_finite() {
            return Err(ViewError::InvalidTransform2d);
        }
        node.local = local;
        Ok(())
    }

    /// Compose `parent_world * local` from the root down to this node.
    ///
    /// Returns `ViewError::WorldTransformOverflow` if an accumulated pose has
    /// a non-finite coefficient. The tree is left intact.
    pub fn world_transform(&self, id: SceneNodeId) -> Result<Transform2d, ViewError> {
        let mut node = self.node(id)?;
        let mut descendants = Vec::new();
        while let Some(parent) = node.parent {
            descendants.push(node.local);
            node = &self.nodes[&parent];
        }

        let mut world = node.local;
        for local in descendants.into_iter().rev() {
            world = local.then(world);
            if !world.is_finite() {
                return Err(ViewError::WorldTransformOverflow);
            }
        }
        Ok(world)
    }

    fn node(&self, id: SceneNodeId) -> Result<&Node, ViewError> {
        self.nodes.get(&id).ok_or(ViewError::InvalidSceneNodeId)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn composes_from_root_to_leaf_and_keeps_independent_groups() -> Result<(), ViewError> {
        let mut tree = SceneTree2d::new();
        let turn = Transform2d::from_columns([[0.0, 1.0], [-1.0, 0.0], [3.0, 4.0]]);
        let root = tree.add_node(turn, None)?;
        let child = tree.add_node(Transform2d::from_translation([2.0, 0.0]), Some(root))?;
        let shear = Transform2d::from_columns([[1.0, 0.0], [2.0, 1.0], [0.0, 1.0]]);
        let leaf = tree.add_node(shear, Some(child))?;
        let other_root = tree.add_node(Transform2d::from_translation([-3.0, 0.0]), None)?;
        let other_leaf = tree.add_node(shear, Some(other_root))?;

        assert_eq!(tree.world_transform(child)?.to_columns()[2], [3.0, 6.0]);
        assert_eq!(
            tree.world_transform(leaf)?.to_columns(),
            [[0.0, 1.0], [-1.0, 2.0], [2.0, 6.0]]
        );
        let other_world = tree.world_transform(other_leaf)?;
        tree.set_local_transform(root, Transform2d::from_translation([4.0, 5.0]))?;
        assert_eq!(tree.world_transform(child)?.to_columns()[2], [6.0, 5.0]);
        assert_eq!(
            tree.world_transform(leaf)?.to_columns(),
            [[1.0, 0.0], [2.0, 1.0], [6.0, 6.0]]
        );
        assert_eq!(tree.world_transform(other_leaf)?, other_world);
        Ok(())
    }

    #[test]
    fn rejects_foreign_nodes_and_non_finite_locals_before_mutating() -> Result<(), ViewError> {
        let mut tree = SceneTree2d::new();
        let identity = Transform2d::IDENTITY;
        let foreign = SceneTree2d::new().add_node(identity, None)?;
        let root = tree.add_node(identity, None)?;
        let child = tree.add_node(Transform2d::from_translation([2.0, 0.0]), Some(root))?;
        let before = tree.world_transform(child)?;
        let invalid = Transform2d::from_translation([f32::NAN, 0.0]);

        assert!(matches!(
            tree.add_node(identity, Some(foreign)),
            Err(ViewError::InvalidSceneNodeId)
        ));
        assert!(matches!(
            tree.add_node(invalid, Some(root)),
            Err(ViewError::InvalidTransform2d)
        ));
        assert!(matches!(
            tree.set_local_transform(foreign, identity),
            Err(ViewError::InvalidSceneNodeId)
        ));
        assert!(matches!(
            tree.set_local_transform(root, invalid),
            Err(ViewError::InvalidTransform2d)
        ));
        assert!(matches!(
            tree.world_transform(foreign),
            Err(ViewError::InvalidSceneNodeId)
        ));
        assert_eq!(tree.nodes.len(), 2);
        assert_eq!(tree.world_transform(child)?, before);
        Ok(())
    }

    #[test]
    fn reports_world_overflow_and_recovers_after_editing_an_ancestor() -> Result<(), ViewError> {
        let mut tree = SceneTree2d::new();
        let large = Transform2d::from_translation([f32::MAX, 0.0]);
        let root = tree.add_node(large, None)?;
        let child = tree.add_node(large, Some(root))?;

        assert_eq!(tree.world_transform(root)?, large);
        assert!(matches!(
            tree.world_transform(child),
            Err(ViewError::WorldTransformOverflow)
        ));
        tree.set_local_transform(root, Transform2d::IDENTITY)?;
        assert_eq!(tree.world_transform(child)?, large);
        Ok(())
    }
}
