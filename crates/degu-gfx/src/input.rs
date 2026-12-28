use std::collections::{BTreeMap, BTreeSet};

/// Mapping from viewport-relative CSS coordinates to the current drawable pixels.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct CanvasMetrics {
    /// Top-left of the canvas drawing area in viewport CSS pixels.
    pub origin: [f64; 2],
    /// Width and height of that area in CSS pixels.
    pub css_size: [f64; 2],
    /// Actual drawable width and height in physical pixels.
    pub drawable_size: [u32; 2],
}

impl CanvasMetrics {
    /// Convert a client position to drawable pixels, with X right and Y down.
    ///
    /// Coordinates outside the canvas are retained. Invalid or empty metrics
    /// and non-finite positions return `None`.
    pub fn position(self, client: [f64; 2]) -> Option<[f64; 2]> {
        let mut position = [0.0; 2];
        for axis in 0..2 {
            let css_size = self.css_size[axis];
            if !css_size.is_finite() || css_size <= 0.0 || self.drawable_size[axis] == 0 {
                return None;
            }
            position[axis] = ((client[axis] - self.origin[axis]) / css_size)
                * f64::from(self.drawable_size[axis]);
            if !position[axis].is_finite() {
                return None;
            }
        }
        Some(position)
    }
}

/// Normalized input from the host. Positions are drawable pixels from the top left.
#[derive(Clone, Debug, PartialEq)]
pub enum InputEvent {
    Focus(bool),
    /// A physical key code, using UI Events names such as `ShiftLeft` and `KeyA`.
    Key {
        code: String,
        down: bool,
        repeat: bool,
    },
    PointerMoved([f64; 2]),
    Primary {
        down: bool,
        position: [f64; 2],
    },
    PointerLeft,
    /// Clear held input while preserving the current focus.
    Cancel,
}

/// A touch contact transition. Positions are drawable pixels from the top left.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum TouchInputEvent {
    Start { id: i32, position: [f64; 2] },
    Move { id: i32, position: [f64; 2] },
    End { id: i32 },
    Cancel { id: i32 },
}

/// Host-fed input for one view. The host owns listeners and pointer capture.
///
/// A new state is unfocused. Apply events in platform order and drain changes
/// during update. Draining preserves the held state. Touch contacts and their
/// changes use an independent channel from keys, primary pointer and position.
#[derive(Default, Debug)]
pub struct InputState {
    focused: bool,
    keys: BTreeSet<String>,
    position: Option<[f64; 2]>,
    primary_down: bool,
    changes: Vec<InputEvent>,
    touches: BTreeMap<i32, [f64; 2]>,
    touch_changes: Vec<TouchInputEvent>,
}

impl InputState {
    pub fn focused(&self) -> bool {
        self.focused
    }

    /// Iterate over the physical key codes currently held, including modifiers.
    pub fn held_keys(&self) -> impl Iterator<Item = &str> {
        self.keys.iter().map(String::as_str)
    }

    pub fn key_down(&self, code: &str) -> bool {
        self.keys.contains(code)
    }

    pub fn primary_down(&self) -> bool {
        self.primary_down
    }

    pub fn position(&self) -> Option<[f64; 2]> {
        self.position
    }

    /// Iterate over active touch contacts ordered by identifier.
    pub fn touches(&self) -> impl Iterator<Item = (i32, [f64; 2])> + '_ {
        self.touches.iter().map(|(&id, &position)| (id, position))
    }

    pub fn touch_position(&self, id: i32) -> Option<[f64; 2]> {
        self.touches.get(&id).copied()
    }

    /// Drain accepted changes in order, including pairs between draws.
    pub fn take_changes(&mut self) -> Vec<InputEvent> {
        std::mem::take(&mut self.changes)
    }

    /// Drain accepted touch changes in order, including pairs between draws.
    pub fn take_touch_changes(&mut self) -> Vec<TouchInputEvent> {
        std::mem::take(&mut self.touch_changes)
    }

    /// Invalidate positions from the previous drawable mapping.
    ///
    /// Drops queued positional changes, cancels an active press and invalidates
    /// touch contacts. Held keys survive a geometry change when there is no
    /// active press.
    pub fn reset_pointer(&mut self) -> bool {
        self.changes.retain(|event| {
            !matches!(
                event,
                InputEvent::PointerMoved(_) | InputEvent::Primary { .. }
            )
        });
        let pointer = self.push(InputEvent::PointerLeft);
        let touches = self.reset_touches();
        pointer || touches
    }

    /// Invalidate touch contacts without affecting keys or the primary pointer.
    ///
    /// Drops queued starts and moves from the previous mapping, retains queued
    /// terminals and appends a local cancellation for each active contact.
    pub fn reset_touches(&mut self) -> bool {
        let mut changed = false;
        self.touch_changes.retain(|event| match event {
            TouchInputEvent::Start { .. } | TouchInputEvent::Move { .. } => {
                changed = true;
                false
            }
            TouchInputEvent::End { .. } | TouchInputEvent::Cancel { .. } => true,
        });
        for (id, _) in std::mem::take(&mut self.touches) {
            changed = true;
            self.touch_changes.push(TouchInputEvent::Cancel { id });
        }
        changed
    }

    /// Apply a host touch event and report whether there is a new change.
    ///
    /// Unfocused input, invalid positions, duplicate starts, moves of inactive
    /// contacts and terminals of inactive contacts leave the state intact.
    pub fn push_touch(&mut self, event: TouchInputEvent) -> bool {
        if !self.focused {
            return false;
        }
        match event {
            TouchInputEvent::Start { id, position } => {
                if !finite_position(position) || self.touches.contains_key(&id) {
                    return false;
                }
                self.touches.insert(id, position);
            }
            TouchInputEvent::Move { id, position } => {
                if !finite_position(position) {
                    return false;
                }
                let Some(current) = self.touches.get_mut(&id) else {
                    return false;
                };
                if *current == position {
                    return false;
                }
                *current = position;
            }
            TouchInputEvent::End { id } | TouchInputEvent::Cancel { id } => {
                if self.touches.remove(&id).is_none() {
                    return false;
                }
            }
        }
        self.touch_changes.push(event);
        true
    }

    /// Apply a host event and report whether there is a new change to consume.
    ///
    /// Losing focus clears held input and emits `Focus(false)`. Explicit
    /// cancellation emits `Cancel` once when there is held input or a position.
    /// Leaving the pointer region cancels if the primary button is down.
    /// Focus gain, repeats and unmatched releases never recreate held input.
    pub fn push(&mut self, event: InputEvent) -> bool {
        match &event {
            InputEvent::Focus(focused) if *focused != self.focused => {
                self.focused = *focused;
                if !focused {
                    self.clear();
                }
            }
            _ if !self.focused => return false,
            InputEvent::Key { code, down, repeat } if !code.is_empty() => {
                let changed = if *down {
                    !repeat && self.keys.insert(code.clone())
                } else {
                    self.keys.remove(code)
                };
                if !changed {
                    return false;
                }
            }
            InputEvent::PointerMoved(position) if finite_position(*position) => {
                if self.position == Some(*position) {
                    return false;
                }
                self.position = Some(*position);
            }
            InputEvent::Primary { down, position }
                if *down != self.primary_down && finite_position(*position) =>
            {
                self.primary_down = *down;
                self.position = Some(*position);
            }
            InputEvent::PointerLeft if self.primary_down => return self.push(InputEvent::Cancel),
            InputEvent::PointerLeft if self.position.is_some() => self.position = None,
            InputEvent::Cancel
                if self.primary_down
                    || self.position.is_some()
                    || !self.keys.is_empty()
                    || !self.touches.is_empty() =>
            {
                self.clear();
            }
            _ => return false,
        }
        self.changes.push(event);
        true
    }

    fn clear(&mut self) {
        self.keys.clear();
        self.primary_down = false;
        self.position = None;
        for (id, _) in std::mem::take(&mut self.touches) {
            self.touch_changes.push(TouchInputEvent::Cancel { id });
        }
    }
}

fn finite_position(position: [f64; 2]) -> bool {
    position.into_iter().all(f64::is_finite)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn shift(down: bool, repeat: bool) -> InputEvent {
        InputEvent::Key {
            code: "ShiftLeft".into(),
            down,
            repeat,
        }
    }

    fn primary(down: bool) -> InputEvent {
        InputEvent::Primary {
            down,
            position: [20.0, 40.0],
        }
    }

    #[test]
    fn input_focus_loss_requires_fresh_presses_even_when_release_arrives_late() {
        let mut input = InputState::default();
        assert!(!input.push(shift(true, false)));
        assert!(input.push(InputEvent::Focus(true)));
        assert!(input.push(shift(true, false)));
        assert!(input.push(primary(true)));
        assert!(input.key_down("ShiftLeft"));
        assert!(input.primary_down());

        assert!(input.push(InputEvent::Focus(false)));
        assert!(!input.push(primary(false)));
        assert!(!input.push(InputEvent::Focus(false)));
        assert!(input.push(InputEvent::Focus(true)));
        assert!(!input.push(shift(true, true)));
        assert!(!input.push(shift(false, false)));
        assert!(!input.push(primary(false)));
        assert_eq!(input.position(), None);
        assert!(!input.key_down("ShiftLeft"));
        assert!(!input.primary_down());
        assert_eq!(
            input.take_changes(),
            [
                InputEvent::Focus(true),
                shift(true, false),
                primary(true),
                InputEvent::Focus(false),
                InputEvent::Focus(true),
            ]
        );
        assert!(input.push(primary(true)));
        assert!(input.push(primary(false)));
        assert_eq!(input.take_changes(), [primary(true), primary(false)]);
        assert!(input.take_changes().is_empty());
    }

    #[test]
    fn input_pointer_leave_cancels_once_and_keeps_the_view_focused() {
        let mut input = InputState::default();
        input.push(InputEvent::Focus(true));
        input.push(shift(true, false));
        input.push(primary(true));
        input.take_changes();

        assert!(input.push(InputEvent::PointerLeft));
        assert!(!input.push(InputEvent::Cancel));
        assert!(!input.push(primary(false)));
        assert_eq!(input.take_changes(), [InputEvent::Cancel]);
        assert!(input.focused());
        assert_eq!(input.held_keys().count(), 0);
        assert_eq!(input.position(), None);
        assert!(input.push(primary(true)));
    }

    #[test]
    fn input_geometry_change_discards_positions_from_the_old_extent() {
        let mut input = InputState::default();
        input.push(InputEvent::Focus(true));
        input.push(shift(true, false));
        input.push(primary(true));
        input.push(InputEvent::PointerMoved([30.0, 50.0]));
        assert!(input.reset_pointer());
        assert_eq!(
            input.take_changes(),
            [
                InputEvent::Focus(true),
                shift(true, false),
                InputEvent::Cancel
            ]
        );
        assert!(!input.push(primary(false)));
        assert!(!input.primary_down());
        assert_eq!(input.position(), None);

        input.push(shift(true, false));
        input.push(primary(true));
        input.push(primary(false));
        assert!(input.reset_pointer());
        assert_eq!(
            input.take_changes(),
            [shift(true, false), InputEvent::PointerLeft]
        );
        assert!(input.key_down("ShiftLeft"));
    }

    fn touch_start(id: i32, position: [f64; 2]) -> TouchInputEvent {
        TouchInputEvent::Start { id, position }
    }

    fn touch_move(id: i32, position: [f64; 2]) -> TouchInputEvent {
        TouchInputEvent::Move { id, position }
    }

    #[test]
    fn input_touch_cancellation_is_isolated_and_drain_preserves_contacts() {
        let mut input = InputState::default();
        input.push(InputEvent::Focus(true));
        input.push(shift(true, false));
        input.take_changes();

        assert!(input.push_touch(touch_start(1, [10.0, 20.0])));
        assert!(input.push_touch(touch_start(2, [30.0, 40.0])));
        assert!(input.push_touch(touch_move(1, [11.0, 21.0])));
        assert_eq!(
            input.touches().collect::<Vec<_>>(),
            vec![(1, [11.0, 21.0]), (2, [30.0, 40.0])]
        );
        assert_eq!(
            input.take_touch_changes(),
            vec![
                touch_start(1, [10.0, 20.0]),
                touch_start(2, [30.0, 40.0]),
                touch_move(1, [11.0, 21.0]),
            ]
        );
        assert_eq!(input.touches().count(), 2);

        assert!(input.push_touch(TouchInputEvent::Cancel { id: 1 }));
        assert_eq!(input.touch_position(1), None);
        assert_eq!(input.touch_position(2), Some([30.0, 40.0]));
        assert!(input.key_down("ShiftLeft"));
        assert_eq!(
            input.take_touch_changes(),
            vec![TouchInputEvent::Cancel { id: 1 }]
        );

        assert!(input.push_touch(touch_move(2, [31.0, 41.0])));
        assert!(input.push_touch(TouchInputEvent::End { id: 2 }));
        assert_eq!(input.touches().count(), 0);
        assert_eq!(
            input.take_touch_changes(),
            vec![touch_move(2, [31.0, 41.0]), TouchInputEvent::End { id: 2 },]
        );
        assert!(input.take_touch_changes().is_empty());
        assert!(input.key_down("ShiftLeft"));

        let mut reversed = InputState::default();
        reversed.push(InputEvent::Focus(true));
        reversed.push(shift(true, false));
        reversed.push_touch(touch_start(1, [10.0, 20.0]));
        reversed.push_touch(touch_start(2, [30.0, 40.0]));
        reversed.take_touch_changes();
        assert!(reversed.push_touch(TouchInputEvent::Cancel { id: 2 }));
        assert_eq!(reversed.touch_position(1), Some([10.0, 20.0]));
        assert_eq!(reversed.touch_position(2), None);
        assert!(reversed.key_down("ShiftLeft"));
        assert_eq!(
            reversed.take_touch_changes(),
            vec![TouchInputEvent::Cancel { id: 2 }]
        );
    }

    #[test]
    fn input_touch_rejects_invalid_duplicates_and_stale_transitions() {
        let mut input = InputState::default();
        assert!(!input.push_touch(touch_start(1, [0.0, 0.0])));
        assert_eq!(input.touches().count(), 0);
        assert!(input.take_touch_changes().is_empty());

        input.push(InputEvent::Focus(true));
        input.take_changes();
        assert!(!input.push_touch(touch_start(1, [f64::NAN, 0.0])));
        assert!(!input.push_touch(touch_start(1, [0.0, f64::INFINITY])));
        assert!(input.push_touch(touch_start(1, [4.0, 5.0])));
        assert!(!input.push_touch(touch_start(1, [6.0, 7.0])));
        assert_eq!(input.touch_position(1), Some([4.0, 5.0]));
        assert!(!input.push_touch(touch_move(2, [1.0, 2.0])));
        assert!(!input.push_touch(TouchInputEvent::End { id: 2 }));
        assert!(!input.push_touch(TouchInputEvent::Cancel { id: 2 }));
        assert!(!input.push_touch(touch_move(1, [f64::NEG_INFINITY, 0.0])));
        assert!(!input.push_touch(touch_move(1, [4.0, 5.0])));
        assert_eq!(input.take_touch_changes(), vec![touch_start(1, [4.0, 5.0])]);
        assert!(input.push_touch(touch_move(1, [4.0, 6.0])));
        assert!(input.push_touch(TouchInputEvent::End { id: 1 }));
        assert!(!input.push_touch(TouchInputEvent::End { id: 1 }));
        assert!(!input.push_touch(TouchInputEvent::Cancel { id: 1 }));
        assert!(!input.push_touch(touch_move(1, [4.0, 7.0])));
        assert_eq!(
            input.take_touch_changes(),
            vec![touch_move(1, [4.0, 6.0]), TouchInputEvent::End { id: 1 },]
        );
        assert!(input.push_touch(touch_start(-5, [0.0, 1.0])));
        assert!(input.push_touch(TouchInputEvent::Cancel { id: -5 }));
        assert_eq!(
            input.take_touch_changes(),
            vec![
                touch_start(-5, [0.0, 1.0]),
                TouchInputEvent::Cancel { id: -5 },
            ]
        );
    }

    #[test]
    fn input_touch_resets_drop_old_geometry_and_cancel_active_contacts() {
        let mut input = InputState::default();
        input.push(InputEvent::Focus(true));
        input.push(shift(true, false));
        input.take_changes();
        input.push_touch(touch_start(1, [1.0, 2.0]));
        input.push_touch(touch_start(2, [3.0, 4.0]));
        input.take_touch_changes();
        input.push_touch(touch_move(1, [5.0, 6.0]));
        input.push_touch(TouchInputEvent::End { id: 2 });

        assert!(input.reset_touches());
        assert_eq!(input.touches().count(), 0);
        assert_eq!(
            input.take_touch_changes(),
            vec![
                TouchInputEvent::End { id: 2 },
                TouchInputEvent::Cancel { id: 1 },
            ]
        );
        assert!(input.key_down("ShiftLeft"));
        assert!(!input.reset_touches());

        assert!(input.push_touch(touch_start(3, [7.0, 8.0])));
        input.take_touch_changes();
        assert!(input.push_touch(touch_move(3, [8.0, 9.0])));
        assert!(input.reset_pointer());
        assert_eq!(input.touches().count(), 0);
        assert_eq!(
            input.take_touch_changes(),
            vec![TouchInputEvent::Cancel { id: 3 }]
        );
        assert!(input.key_down("ShiftLeft"));

        assert!(input.push_touch(touch_start(5, [1.0, 1.0])));
        input.take_touch_changes();
        assert!(input.push_touch(touch_start(6, [2.0, 2.0])));
        assert!(input.push_touch(TouchInputEvent::End { id: 5 }));
        assert!(input.reset_pointer());
        assert_eq!(
            input.take_touch_changes(),
            vec![
                TouchInputEvent::End { id: 5 },
                TouchInputEvent::Cancel { id: 6 },
            ]
        );
        assert!(input.key_down("ShiftLeft"));

        assert!(input.push(primary(true)));
        assert!(input.push_touch(touch_start(7, [0.0, 0.0])));
        input.take_changes();
        input.take_touch_changes();
        assert!(input.reset_pointer());
        assert!(!input.key_down("ShiftLeft"));
        assert_eq!(input.take_changes(), vec![InputEvent::Cancel]);
        assert_eq!(
            input.take_touch_changes(),
            vec![TouchInputEvent::Cancel { id: 7 }]
        );
    }

    #[test]
    fn input_focus_loss_and_global_cancel_clear_all_touches_with_local_terminals() {
        let mut input = InputState::default();
        input.push(InputEvent::Focus(true));
        input.push(shift(true, false));
        input.push_touch(touch_start(1, [1.0, 2.0]));
        input.push_touch(touch_start(2, [3.0, 4.0]));
        input.take_changes();
        input.take_touch_changes();

        assert!(input.push(InputEvent::Focus(false)));
        assert_eq!(input.touches().count(), 0);
        assert_eq!(
            input.take_touch_changes(),
            vec![
                TouchInputEvent::Cancel { id: 1 },
                TouchInputEvent::Cancel { id: 2 },
            ]
        );
        assert_eq!(input.take_changes(), vec![InputEvent::Focus(false)]);
        assert!(!input.push_touch(TouchInputEvent::End { id: 1 }));
        assert!(input.take_touch_changes().is_empty());

        assert!(input.push(InputEvent::Focus(true)));
        assert!(input.push(shift(true, false)));
        assert!(input.push_touch(touch_start(1, [1.0, 2.0])));
        assert!(input.push_touch(touch_start(2, [3.0, 4.0])));
        input.take_changes();
        input.take_touch_changes();
        assert!(input.push(InputEvent::Cancel));
        assert_eq!(input.take_changes(), vec![InputEvent::Cancel]);
        assert_eq!(input.touches().count(), 0);
        assert!(!input.key_down("ShiftLeft"));
        assert_eq!(
            input.take_touch_changes(),
            vec![
                TouchInputEvent::Cancel { id: 1 },
                TouchInputEvent::Cancel { id: 2 },
            ]
        );

        assert!(input.push_touch(touch_start(9, [0.0, 0.0])));
        input.take_touch_changes();
        assert!(input.push(InputEvent::Cancel));
        assert_eq!(input.take_changes(), vec![InputEvent::Cancel]);
        assert_eq!(
            input.take_touch_changes(),
            vec![TouchInputEvent::Cancel { id: 9 }]
        );
        assert!(!input.push(InputEvent::Cancel));
    }

    #[test]
    fn canvas_input_uses_actual_rounded_extents_and_current_origin() {
        let mut metrics = CanvasMetrics {
            origin: [14.25, -67.0],
            css_size: [100.5, 30.25],
            drawable_size: [151, 45],
        };
        assert_eq!(metrics.position([64.5, -51.875]), Some([75.5, 22.5]));
        assert_eq!(metrics.position([114.75, -67.0]), Some([151.0, 0.0]));
        metrics.origin[1] -= 80.0;
        metrics.drawable_size = [201, 61];
        assert_eq!(metrics.position([64.5, -131.875]), Some([100.5, 30.5]));
        assert_eq!(metrics.position([64.5, f64::INFINITY]), None);
        metrics.drawable_size[0] = 0;
        assert_eq!(metrics.position([64.5, -131.875]), None);
        metrics.drawable_size[0] = 201;
        metrics.css_size[1] = 0.0;
        assert_eq!(metrics.position([64.5, -131.875]), None);
    }
}
