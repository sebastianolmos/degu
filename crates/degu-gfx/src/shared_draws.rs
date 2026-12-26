use std::{
    collections::BTreeMap,
    sync::atomic::{AtomicU64, Ordering},
};

use crate::{
    IndexedMesh, Transform2d, TriangleDisplay, ViewError,
    vertex_color::{DrawTransform, VertexColorGeometry, VertexColorPipelines},
};

/// Identifies a registered mesh in the view that created it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct MeshId(u64);

/// Identifies one placement in the view that created it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct PlacementId(u64);

pub(crate) fn next_id() -> Result<u64, ViewError> {
    // Never recycle a value, including across views.
    static NEXT: AtomicU64 = AtomicU64::new(1);
    let mut id = NEXT.load(Ordering::Relaxed);
    loop {
        let next = id.checked_add(1).ok_or(ViewError::SceneIdExhausted)?;
        match NEXT.compare_exchange_weak(id, next, Ordering::Relaxed, Ordering::Relaxed) {
            Ok(_) => return Ok(id),
            Err(current) => id = current,
        }
    }
}

struct Mesh {
    pending: Option<IndexedMesh>,
    geometry: VertexColorGeometry,
}

struct Placement {
    mesh: MeshId,
    transform: DrawTransform,
}

#[derive(Default)]
pub(crate) struct SharedDraws {
    meshes: BTreeMap<MeshId, Mesh>,
    placements: BTreeMap<PlacementId, Placement>,
}

impl SharedDraws {
    pub(crate) fn has_placements(&self) -> bool {
        !self.placements.is_empty()
    }

    pub(crate) fn register_mesh(&mut self, mesh: IndexedMesh) -> Result<MeshId, ViewError> {
        let id = MeshId(next_id()?);
        self.meshes.insert(
            id,
            Mesh {
                pending: Some(mesh),
                geometry: VertexColorGeometry::default(),
            },
        );
        Ok(id)
    }

    pub(crate) fn release_mesh(&mut self, mesh: MeshId) -> Result<(), ViewError> {
        if self
            .placements
            .values()
            .any(|placement| placement.mesh == mesh)
        {
            return Err(ViewError::MeshInUse);
        }
        self.meshes.remove(&mesh).ok_or(ViewError::InvalidMeshId)?;
        Ok(())
    }

    pub(crate) fn add_placement(
        &mut self,
        mesh: MeshId,
        transform: Transform2d,
    ) -> Result<PlacementId, ViewError> {
        if !self.meshes.contains_key(&mesh) {
            return Err(ViewError::InvalidMeshId);
        }
        let mut pose = DrawTransform::default();
        pose.set(transform)?;
        let id = PlacementId(next_id()?);
        self.placements.insert(
            id,
            Placement {
                mesh,
                transform: pose,
            },
        );
        Ok(id)
    }

    pub(crate) fn set_placement_transform_2d(
        &mut self,
        placement: PlacementId,
        transform: Transform2d,
    ) -> Result<(), ViewError> {
        self.placements
            .get_mut(&placement)
            .ok_or(ViewError::InvalidPlacementId)?
            .transform
            .set(transform)
    }

    pub(crate) fn remove_placement(&mut self, placement: PlacementId) -> Result<(), ViewError> {
        self.placements
            .remove(&placement)
            .ok_or(ViewError::InvalidPlacementId)?;
        Ok(())
    }

    pub(crate) fn prepare(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        pipelines: &mut VertexColorPipelines,
        format: wgpu::TextureFormat,
        display: TriangleDisplay,
    ) {
        if !self.has_placements() {
            return;
        }
        pipelines.prepare(device, format, display);
        for placement in self.placements.values_mut() {
            let mesh = self
                .meshes
                .get_mut(&placement.mesh)
                .expect("placement mesh");
            if let Some(pending) = mesh.pending.take() {
                mesh.geometry.set_indexed_mesh(device, queue, pending);
            }
            mesh.geometry.prepare_edges(device, queue, display);
            placement.transform.prepare(device, queue, pipelines);
        }
    }

    pub(crate) fn draw(
        &self,
        pass: &mut wgpu::RenderPass<'_>,
        pipelines: &VertexColorPipelines,
        display: TriangleDisplay,
    ) {
        for placement in self.placements.values() {
            placement.transform.bind(pass);
            self.meshes[&placement.mesh]
                .geometry
                .draw(pass, pipelines, display);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::QuadDiagonal;

    #[test]
    fn shared_mesh_lifetime_and_identifiers_are_scoped_to_the_view() {
        let mut draws = SharedDraws::default();
        let mut other = SharedDraws::default();
        let quad = IndexedMesh::quad([[1.0; 3]; 4], QuadDiagonal::TopLeftToBottomRight).unwrap();
        let mesh = draws.register_mesh(quad.clone()).unwrap();
        let other_mesh = other.register_mesh(quad).unwrap();
        let identity = Transform2d::IDENTITY;
        let invalid = Transform2d::from_translation([f32::NAN, 0.0]);
        let first = draws.add_placement(mesh, identity).unwrap();
        let second = draws.add_placement(mesh, identity).unwrap();
        assert!(matches!(
            draws.add_placement(other_mesh, identity),
            Err(ViewError::InvalidMeshId)
        ));
        assert!(matches!(
            draws.add_placement(mesh, invalid),
            Err(ViewError::InvalidTransform2d)
        ));
        assert!(matches!(
            other.remove_placement(first),
            Err(ViewError::InvalidPlacementId)
        ));
        assert_eq!(draws.placements.len(), 2);
        assert!(matches!(
            draws.release_mesh(mesh),
            Err(ViewError::MeshInUse)
        ));
        draws.remove_placement(first).unwrap();
        assert!(matches!(
            draws.set_placement_transform_2d(first, identity),
            Err(ViewError::InvalidPlacementId)
        ));
        assert!(matches!(
            draws.release_mesh(mesh),
            Err(ViewError::MeshInUse)
        ));
        draws.remove_placement(second).unwrap();
        let replacement = draws.add_placement(mesh, identity).unwrap();
        assert_ne!(first, replacement);
        draws.remove_placement(replacement).unwrap();
        draws.release_mesh(mesh).unwrap();
        assert!(matches!(
            draws.add_placement(mesh, identity),
            Err(ViewError::InvalidMeshId)
        ));
    }
}
