import type {
  BrowserCameraFrame, BrowserSceneTree2d, CanvasView, FragmentMaterialPreparation as WasmFragmentMaterialPreparation,
  MeshHandle, PlacementHandle, SceneNodeHandle,
} from "#degu-web";
import type { TouchInput, TouchInputEvent } from "./input.js";
import { wrapInput } from "./wrap-input.js";
import type { ControlsUpdate, ControlsView } from "./controls.js";
import type { TimeStepper } from "./time.js";
export type { StepMode, TimeStepper, TimeSteps } from "./time.js";
export type { Control, ControlChange, ControlColor, ControlValue, ControlsUpdate, ControlsView } from "./controls.js";
export type {
  CanvasMetrics, Input, InputEvent, InputFrame, InputPoint, TouchContact, TouchFrame, TouchInput,
  TouchInputEvent,
} from "./input.js";

/** Linear RGBA components in the range [0, 1]. */
export type ClearColor = readonly [number, number, number, number];

/** Linear RGB components in [0, 1]. */
export type VertexColor = readonly [number, number, number];
export interface CircleOptions {
  readonly radius: number;
  readonly innerRadius?: number;
  readonly sides: number;
  readonly color: VertexColor;
}
export interface TriangleVertex {
  readonly position: readonly [number, number];
  readonly color: VertexColor;
}
export type Triangle =
  | { readonly colors: readonly [VertexColor, VertexColor, VertexColor] }
  | { readonly vertices: readonly [TriangleVertex, TriangleVertex, TriangleVertex] };

export type QuadDiagonal = "top-left-to-bottom-right" | "bottom-left-to-top-right";
export interface RectangleOptions {
  readonly width: number;
  readonly height: number;
  /** Linear RGB in top-left, bottom-left, bottom-right, top-right order. */
  readonly colors: readonly [VertexColor, VertexColor, VertexColor, VertexColor];
  readonly diagonal: QuadDiagonal;
}
export type TriangleDisplay = "fill" | "lines" | "overlay";
/** Columns of an affine 2D transform: transformed X axis, Y axis and origin. */
export type Transform2d = readonly [
  x: readonly [number, number],
  y: readonly [number, number],
  origin: readonly [number, number],
];

declare const sceneNodeIdBrand: unique symbol;
/** Identifies a node in the scene tree that created it. */
export type SceneNodeId = { readonly [sceneNodeIdBrand]: true };

/** A GPU-independent hierarchy of affine poses under an implicit identity root. */
export interface SceneTree2d {
  /** Add under an existing parent, or omit the parent to use the implicit root. */
  addNode(local: Transform2d, parent?: SceneNodeId): SceneNodeId;
  /** Replace a node's pose relative to its parent. Rejected updates preserve the previous pose. */
  setLocalTransform(node: SceneNodeId, local: Transform2d): void;
  /** Compose the node's pose with its ancestors and return a snapshot in world space. */
  worldTransform(node: SceneNodeId): Transform2d;
  /** Release the tree and invalidate its node identifiers. Repeated calls are safe. */
  dispose(): void;
}
/** A half-open rectangle in drawable pixels, measured from the top left. */
export interface PixelRect {
  readonly origin: readonly [number, number];
  readonly size: readonly [number, number];
}

export interface CameraPose2d {
  readonly center: readonly [number, number];
  readonly zoom: number;
}

/** Projection, inverse projection and clip rectangle for one drawable extent. */
export interface CameraFrame2d {
  readonly worldToClip: Transform2d;
  readonly clipRect: PixelRect;
  worldToPixel(world: readonly [number, number]): readonly [number, number];
  pixelToWorld(pixel: readonly [number, number]): readonly [number, number];
  /** Return a pose at an absolute zoom, with the anchor fixed in drawable pixels. */
  zoomAt(pixel: readonly [number, number], zoom: number): CameraPose2d;
  dispose(): void;
}

export interface Camera2d {
  /** Resolve a projection for the actual drawable size. The caller owns the returned frame. */
  frame(drawableSize: readonly [number, number], pose: CameraPose2d): CameraFrame2d | undefined;
}
/** A white XY grid centered at the world origin. Both distances are in world units. */
export interface Grid2d {
  readonly halfExtent: number;
  readonly spacing: number;
}
export interface Inspection2d {
  /** Show axes for the main geometry. Defaults to false. */
  readonly localAxes?: boolean;
  /** Show axes at the world origin. Defaults to false. */
  readonly worldAxes?: boolean;
  /** Positive axis length in each pair's own space. Defaults to 1. */
  readonly axisLength?: number;
  /** Grid settings. By default the grid is hidden. */
  readonly grid?: Grid2d;
  /** Map the grid and world axes to clip XY. Defaults to identity. */
  readonly worldToClip?: Transform2d;
}
export interface IndexedMeshData {
  readonly vertices: readonly TriangleVertex[];
  readonly indices: readonly number[];
}
export type IndexedMesh =
  | {
      /** Quad colors in top-left, bottom-left, bottom-right, top-right order. */
      readonly colors: readonly [VertexColor, VertexColor, VertexColor, VertexColor];
      readonly diagonal: QuadDiagonal;
    }
  | IndexedMeshData;

export interface TexturedVertex {
  readonly position: readonly [number, number];
  /** (0, 0) is the top left. Finite coordinates outside the unit range are valid. */
  readonly uv: readonly [number, number];
}

export interface TexturedMesh {
  readonly vertices: readonly TexturedVertex[];
  readonly indices: readonly number[];
}

export interface TextureSampling {
  readonly address: "clamp" | "repeat";
  readonly filter: "nearest" | "linear";
}

export type TextureSlot = "a" | "b";
export type TexturePairParameters =
  | { readonly mode: "split"; readonly x: number }
  | { readonly mode: "blend"; readonly weight: number };

export interface UvDistortionParameters {
  /** Displacement amplitude in UV units for X and Y, each in [0, 1]. */
  readonly strength: readonly [number, number];
  /** Distortion phase in cycles for X and Y, each in [0, 1). */
  readonly phase: readonly [number, number];
  /** Average each wave with its linear noise channel when true. */
  readonly noiseEnabled: boolean;
}

export interface FragmentMaterialParameters {
  /** Normalized split position in [0, 1], validated as float32. Defaults to 0.5. */
  readonly split: number;
}
export type FragmentMaterialPhase = "module" | "pipeline";
export type FragmentMaterialDiagnosticCode =
  | "FRAGMENT_MATERIAL_MODULE_ERROR"
  | "FRAGMENT_MATERIAL_PIPELINE_ERROR";
export interface FragmentMaterialLocation {
  readonly line: number;
  readonly column: number;
}
export interface FragmentMaterialDiagnostic {
  readonly code: FragmentMaterialDiagnosticCode;
  readonly phase: FragmentMaterialPhase;
  readonly message: string;
  readonly location?: FragmentMaterialLocation;
}
export type FragmentMaterialResult =
  | { readonly status: "installed" }
  | { readonly status: "superseded" }
  | { readonly status: "rejected"; readonly diagnostic: FragmentMaterialDiagnostic };

export type TextureColorSpace = "srgb" | "linear";
/** Encoded PNG/JPEG bytes, or a host function that acquires those bytes. */
export type TextureSource = Uint8Array | (() => PromiseLike<Uint8Array>);

declare const spriteImageIdBrand: unique symbol;
/** Identifies a sprite image in the canvas view that registered it. */
export type SpriteImageId = { readonly [spriteImageIdBrand]: true };

/** One centered unit quad. UV (0, 0) is the top left and sampling clamps to the edges. */
export interface Sprite2d {
  readonly image: SpriteImageId;
  /** Maps the unit square to clip space independently of the main geometry. */
  readonly transform: Transform2d;
  /** Linear RGB multiplier in [0, 1]. */
  readonly tint: VertexColor;
  /** Reflect U within the sampled region without moving the quad. */
  readonly flipX: boolean;
  /** Blend over earlier draws, or discard alpha below 0.5 and write opaque color. */
  readonly alpha: "blend" | "cutout";
  readonly filter: TextureSampling["filter"];
  /** Optional pixel region with top-left origin and exclusive right and bottom edges. */
  readonly region?: PixelRect;
}

/** One ordered sprite group sharing a grayscale factor in [0, 1]. */
export interface SpriteGroup2d {
  /** Draws copied in order inside this group. Empty groups draw nothing. */
  readonly draws: readonly Sprite2d[];
  /** 0 keeps tinted linear RGB and 1 averages its channels while preserving alpha. */
  readonly grayscale: number;
}

/** Linear RGBA components in [0, 1] with straight alpha for collider overlays. */
export type ColliderOverlayColor = readonly [number, number, number, number];

/** Linear RGBA components in [0, 1] with straight alpha for virtual gamepad colors. */
export type VirtualGamepadColor = readonly [number, number, number, number];

export interface VirtualGamepadPalette {
  readonly base: VirtualGamepadColor;
  readonly knob: VirtualGamepadColor;
  readonly knobActive: VirtualGamepadColor;
  readonly button: VirtualGamepadColor;
  readonly buttonActive: VirtualGamepadColor;
}

/**
 * Logical top-left gamepad configuration. The board and controls use X right
 * and Y down; the view fits and maps them uniformly and independently of the
 * game camera.
 */
export interface VirtualGamepadConfig {
  readonly boardSize: readonly [number, number];
  readonly joystickCenter: readonly [number, number];
  readonly joystickRadius: number;
  readonly knobRadius: number;
  /** Dead zone in logical units, at least 0 and below the joystick radius. */
  readonly deadZone: number;
  readonly buttonCenter: readonly [number, number];
  readonly buttonRadius: number;
  readonly palette: VirtualGamepadPalette;
}

export interface VirtualGamepadState {
  /** Continuous direction with X right and Y up, with length at most 1. */
  readonly direction: readonly [number, number];
  readonly buttonDown: boolean;
}

/** One application-supplied 2D collider aid in world units. */
export type ColliderOverlay2d =
  | {
      readonly shape: "bounds";
      readonly center: readonly [number, number];
      /** Positive full width and height in world units. */
      readonly size: readonly [number, number];
      readonly color: ColliderOverlayColor;
    }
  | {
      readonly shape: "circle";
      readonly center: readonly [number, number];
      /** Positive finite radius in world units. */
      readonly radius: number;
      readonly color: ColliderOverlayColor;
    };

declare const meshIdBrand: unique symbol;
declare const placementIdBrand: unique symbol;
/** Identifies an indexed mesh registered in one view. */
export type MeshId = { readonly [meshIdBrand]: true };
/** Identifies one placement in one view. */
export type PlacementId = { readonly [placementIdBrand]: true };

export type DeguErrorCode =
  | "GPU_UNAVAILABLE"
  | "SURFACE_ERROR"
  | "DEVICE_LOST"
  | "INVALID_CLEAR_COLOR"
  | "INVALID_TRIANGLE"
  | "INVALID_INDEXED_MESH"
  | "INVALID_TRIANGLE_DISPLAY"
  | "INVALID_TRANSFORM_2D"
  | "INVALID_SCENE_NODE_ID"
  | "WORLD_TRANSFORM_OVERFLOW"
  | "SCENE_TREE_DISPOSED"
  | "INVALID_CAMERA_2D"
  | "INVALID_SCENE_CLIP"
  | "CAMERA_FRAME_DISPOSED"
  | "TIME_STEPPER_DISPOSED"
  | "INVALID_INSPECTION_2D"
  | "INVALID_MESH_ID"
  | "INVALID_PLACEMENT_ID"
  | "MESH_IN_USE"
  | "SCENE_ID_EXHAUSTED"
  | "INVALID_CIRCLE"
  | "INVALID_SIZE"
  | "INVALID_CONTROLS"
  | "VIEW_DISPOSED";

export type TextureErrorCode = "INVALID_TEXTURE" | "INVALID_TEXTURE_UV_SCALE" |
  "INVALID_TEXTURE_PAIR_PARAMETERS" | "INVALID_UV_DISTORTION_PARAMETERS" | "TEXTURE_LOAD_FAILED";
export type FragmentMaterialErrorCode = "INVALID_FRAGMENT_MATERIAL_PARAMETERS";
export type SpriteErrorCode = "INVALID_SPRITE" | "INVALID_SPRITE_REGION" |
  "INVALID_SPRITE_GROUP" | "INVALID_SPRITE_IMAGE_ID" | "SPRITE_IMAGE_IN_USE";
export type ColliderOverlayErrorCode = "INVALID_COLLIDER_OVERLAY_2D";
export type VirtualGamepadErrorCode = "INVALID_VIRTUAL_GAMEPAD_CONFIG";
type ErrorCode = DeguErrorCode | TextureErrorCode | FragmentMaterialErrorCode | SpriteErrorCode |
  ColliderOverlayErrorCode | VirtualGamepadErrorCode;

export class DeguError<Code extends ErrorCode = DeguErrorCode> extends Error {
  constructor(readonly code: Code, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "DeguError";
  }
}

export interface View {
  setClearColor(color: ClearColor): void;
  /** Set physical pixel dimensions. Either zero dimension suspends frame acquisition. */
  resize(width: number, height: number): void;
  draw(): void;
  dispose(): void;
}

export interface TriangleView extends View {
  /** Replace the geometry with a triangle. Primitive colors are ordered top, bottom-left, bottom-right. */
  setTriangle(triangle: Triangle): void;
}

export interface IndexedMeshView extends TriangleView {
  /** Replace the geometry with a quad primitive or an explicit indexed triangle list. */
  setIndexedMesh(mesh: IndexedMesh): void;
}

export interface TriangleDisplayView extends IndexedMeshView {
  /** Select filled triangles, white edges, or filled triangles with white edges. Defaults to fill. */
  setTriangleDisplay(display: TriangleDisplay): void;
}

export interface Transform2dView extends TriangleDisplayView {
  /** Map geometry XY to clip space. Defaults to identity and persists across geometry changes. */
  setTransform2d(transform: Transform2d): void;
}

export interface GuideMeshView extends Transform2dView {
  /** Draw a guide mesh in clip space over the main geometry. Pass null to remove it. */
  setGuideMesh(mesh: IndexedMeshData | null): void;
}

export interface DebugDisplayView extends GuideMeshView {
  /** Select the guide mesh display. Defaults to fill. */
  setGuideDisplay(display: TriangleDisplay): void;
  /** Apply a display mode to the whole view. Pass null to use the individual modes. */
  setTriangleDisplayOverride(display: TriangleDisplay | null): void;
}

export interface SharedMeshView extends DebugDisplayView {
  /** Register a mesh for reuse by placements in this view. */
  registerMesh(mesh: IndexedMeshData): MeshId;
  /** Release a mesh whose placements have all been removed. */
  releaseMesh(mesh: MeshId): void;
  /** Draw a placement after the main geometry and before the guide, in insertion order. */
  addPlacement(mesh: MeshId, transform: Transform2d): PlacementId;
  /** Update one placement. A rejected transform leaves the previous value intact. */
  setPlacementTransform2d(placement: PlacementId, transform: Transform2d): void;
  /** Remove a placement and retain its registered mesh. */
  removePlacement(placement: PlacementId): void;
}

export interface Inspection2dView extends SharedMeshView {
  /** Replace the 2D inspection settings. Pass null to hide all aids.
   * Rejected updates preserve the previous configuration.
   */
  setInspection2d(options: Inspection2d | null): void;
}

/** A view created by the facade. */
export interface MountedView extends Inspection2dView {
  /** Physical extent for the next draw, including the device's size limit. */
  drawableSize(): readonly [number, number];
}

export interface SceneClipView extends MountedView {
  /** Clip world draws to drawable pixels. Pass null to restore full drawable drawing. */
  setSceneClip(rect: PixelRect | null): void;
}

/** A view created by DEGU's facade, with optional inspector controls. */
export interface CanvasControlsView extends SceneClipView, ControlsView {}

/** A canvas view with an opaque unlit texture path for its main geometry. */
export interface TexturedCanvasView extends CanvasControlsView {
  /**
   * Replace the main geometry after decoding the selected PNG/JPEG. Returns false
   * if superseded or disposed while loading. Failure preserves the accepted geometry.
   */
  loadTexture(mesh: TexturedMesh, source: TextureSource): Promise<boolean>;
  /** Defaults to clamp and nearest for both axes. */
  setTextureSampling(sampling: TextureSampling): void;
  /** Defaults to sRGB. Interpretation can change without reuploading the image. */
  setTextureColorSpace(colorSpace: TextureColorSpace): void;
  /** Multiply UV coordinates by the corresponding finite component. Defaults to [1, 1]. */
  setTextureUvScale(scale: readonly [number, number]): void;
  /**
   * Replace the main geometry with a mesh that samples two sRGB PNG/JPEG images
   * through independent samplers. Failure preserves the accepted geometry and
   * pending single-texture load. Success cancels that pending load.
   */
  setTexturePairMesh(mesh: TexturedMesh, a: Uint8Array, b: Uint8Array): void;
  /** Set Clamp or Repeat and Nearest or Linear for one slot of the texture pair. */
  setTexturePairSampling(slot: TextureSlot, sampling: TextureSampling): void;
  /**
   * Split at an integer drawable X column or blend by weight in linear RGB.
   * Rejected parameters preserve the accepted mode and values.
   */
  setTexturePairParameters(parameters: TexturePairParameters): void;
  /**
   * Replace the main geometry with a mesh that shifts color lookups using two
   * waves and an optional linear noise map. Color bytes decode as sRGB, noise
   * bytes stay linear Rgba8Unorm data, and both textures use Repeat and Linear
   * sampling. Failure preserves the accepted geometry and pending single-texture
   * load. Success cancels that pending load.
   */
  setUvDistortionMesh(mesh: TexturedMesh, color: Uint8Array, noise: Uint8Array): void;
  /**
   * Set displacement strengths in [0, 1] UV units, phases in [0, 1) cycles and
   * the noise toggle. Rejected values preserve the accepted parameters.
   */
  setUvDistortionParameters(parameters: UvDistortionParameters): void;
  /**
   * Validate an editable fragment WGSL source for template v1 and accept it as
   * the opaque main material when it is still the latest request. Shader
   * rejections resolve with `status: "rejected"` and preserve accepted state.
   */
  applyFragmentMaterial(mesh: TexturedMesh, source: string): Promise<FragmentMaterialResult>;
  /**
   * Set the fragment material split in [0, 1] as float32. Defaults to 0.5.
   * Rejected values preserve the accepted parameters.
   */
  setFragmentMaterialParameters(parameters: FragmentMaterialParameters): void;
}

export interface SpriteCanvasView extends TexturedCanvasView {
  /** Decode encoded PNG/JPEG bytes synchronously. The source may be reused after return. */
  registerSpriteImage(bytes: Uint8Array): SpriteImageId;
  /** Copy a back-to-front list after placements and before axes. Failure preserves the old list. */
  setSprites(draws: readonly Sprite2d[]): void;
  /**
   * Copy ordered groups that each share a finite float32 grayscale factor in [0, 1].
   * Empty groups draw nothing and an empty array clears only sprites. Failure preserves
   * the old list and image uses.
   */
  setSpriteGroups(groups: readonly SpriteGroup2d[]): void;
  /** Remove all uses of the image from the list before releasing it. */
  releaseSpriteImage(image: SpriteImageId): void;
}

/** A sprite view that also draws ordered application-supplied collider aids. */
export interface ColliderOverlayView extends SpriteCanvasView {
  /**
   * Replace the ordered overlay list drawn with `worldToClip` and the scene clip
   * after sprites and before inspection axes, guides and controls. At most 256
   * entries are accepted; a valid empty list clears them. Rejected updates keep
   * the previous transform and list and report `INVALID_COLLIDER_OVERLAY_2D`.
   */
  setColliderOverlays2d(worldToClip: Transform2d, overlays: readonly ColliderOverlay2d[]): void;
}

/** A view that can draw and read an optional configurable virtual gamepad. */
export interface VirtualGamepadView extends ColliderOverlayView {
  /**
   * Configure or remove (`null`) the virtual gamepad. A valid configuration
   * neutralizes active contacts; the first one starts visible. Rejected updates
   * preserve configuration, drawing and values and report
   * `INVALID_VIRTUAL_GAMEPAD_CONFIG`.
   */
  setVirtualGamepad(config: VirtualGamepadConfig | null): void;
  /** Show or hide the gamepad. Hiding removes drawing and neutralizes contacts. */
  setVirtualGamepadVisible(visible: boolean): void;
  /**
   * Apply normalized touch changes in order and return the effective gamepad
   * state. Invalid entries and positions are ignored; hidden or removed
   * gamepads and empty drawables return a neutral state and require fresh starts.
   */
  updateVirtualGamepad(changes: readonly TouchInputEvent[]): VirtualGamepadState;
}

let bridgeReady: Promise<typeof import("#degu-web")> | undefined;

function normalizeError(cause: unknown, fallback: DeguErrorCode): DeguError<ErrorCode> {
  if (cause instanceof DeguError) return cause;
  const code = cause instanceof Error && "code" in cause ? cause.code : undefined;
  const message = cause instanceof Error ? cause.message : String(cause);
  switch (code) {
    case "GPU_UNAVAILABLE":
    case "SURFACE_ERROR":
    case "DEVICE_LOST":
    case "INVALID_CLEAR_COLOR":
    case "INVALID_TRIANGLE":
    case "INVALID_INDEXED_MESH":
    case "INVALID_TEXTURE":
    case "INVALID_TEXTURE_UV_SCALE":
    case "INVALID_TEXTURE_PAIR_PARAMETERS":
    case "INVALID_UV_DISTORTION_PARAMETERS":
    case "INVALID_FRAGMENT_MATERIAL_PARAMETERS":
    case "INVALID_SPRITE":
    case "INVALID_SPRITE_REGION":
    case "INVALID_SPRITE_GROUP":
    case "INVALID_SPRITE_IMAGE_ID":
    case "SPRITE_IMAGE_IN_USE":
    case "INVALID_TRANSFORM_2D":
    case "INVALID_SCENE_NODE_ID":
    case "WORLD_TRANSFORM_OVERFLOW":
    case "INVALID_CAMERA_2D":
    case "INVALID_SCENE_CLIP":
    case "INVALID_INSPECTION_2D":
    case "INVALID_COLLIDER_OVERLAY_2D":
    case "INVALID_VIRTUAL_GAMEPAD_CONFIG":
    case "INVALID_MESH_ID":
    case "INVALID_PLACEMENT_ID":
    case "MESH_IN_USE":
    case "SCENE_ID_EXHAUSTED":
    case "INVALID_CIRCLE":
    case "INVALID_CONTROLS":
      return new DeguError(code, message, { cause });
    default:
      return new DeguError(fallback, message, { cause });
  }
}

function parseFragmentMaterialResult(raw: unknown): FragmentMaterialResult {
  const value = raw as {
    status?: unknown;
    diagnostic?: {
      code?: unknown;
      phase?: unknown;
      message?: unknown;
      location?: { line?: unknown; column?: unknown } | null;
    };
  };
  if (value?.status === "installed") return { status: "installed" };
  if (value?.status === "superseded") return { status: "superseded" };
  const diagnostic = value?.diagnostic;
  if (value?.status === "rejected" && diagnostic &&
      (diagnostic.code === "FRAGMENT_MATERIAL_MODULE_ERROR" ||
        diagnostic.code === "FRAGMENT_MATERIAL_PIPELINE_ERROR") &&
      (diagnostic.phase === "module" || diagnostic.phase === "pipeline") &&
      typeof diagnostic.message === "string") {
    const location = diagnostic.location &&
      typeof diagnostic.location.line === "number" && typeof diagnostic.location.column === "number"
      ? { line: diagnostic.location.line, column: diagnostic.location.column }
      : undefined;
    return {
      status: "rejected",
      diagnostic: {
        code: diagnostic.code,
        phase: diagnostic.phase,
        message: diagnostic.message,
        ...(location ? { location } : {}),
      },
    };
  }
  throw new DeguError("SURFACE_ERROR", "Invalid fragment material result from the bridge.");
}

function loadBridge() {
  bridgeReady ??= import("#degu-web").then(async (module) => {
    await module.default();
    return module;
  }).catch((cause: unknown) => {
    bridgeReady = undefined;
    throw normalizeError(cause, "GPU_UNAVAILABLE");
  });
  return bridgeReady;
}

function encodeControls(value: unknown): string {
  try {
    const encoded = JSON.stringify(value);
    if (encoded !== undefined) return encoded;
  } catch (cause) {
    throw new DeguError("INVALID_CONTROLS", "Control data must be serializable.", { cause });
  }
  throw new DeguError("INVALID_CONTROLS", "Provide control data.");
}

/** Create host-fed input for one view. A GPU and a canvas are unnecessary. */
export async function createInput(): Promise<TouchInput> {
  const bridge = await loadBridge();
  return wrapInput(bridge.BrowserInput.create(), bridge.canvas_position);
}

/** Create a clock with delta steps and running simulation. No canvas or GPU is required. */
export async function createTimeStepper(): Promise<TimeStepper> {
  const { BrowserTimeStepper } = await loadBridge();
  const clock = BrowserTimeStepper.create();
  let disposed = false;
  function live() {
    if (disposed) throw new DeguError("TIME_STEPPER_DISPOSED", "The time stepper was disposed.");
    return clock;
  }
  return {
    setMode(mode) {
      if (mode !== "delta" && mode !== "fixed") throw new TypeError("Expected delta or fixed mode.");
      live().set_fixed(mode === "fixed");
    },
    setPaused(paused) {
      live().set_paused(paused);
    },
    reset() {
      live().reset();
    },
    advance(elapsed) {
      const [count, seconds] = live().advance(elapsed);
      return { count, seconds };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clock.free();
    },
  };
}

/** Create an empty scene tree without a canvas or GPU. */
export async function createSceneTree2d(): Promise<SceneTree2d> {
  const bridge = await loadBridge();
  let tree: BrowserSceneTree2d | undefined = bridge.BrowserSceneTree2d.create();
  const nodes = new Map<SceneNodeId, SceneNodeHandle>();

  function withTree<Result>(operation: (active: BrowserSceneTree2d) => Result): Result {
    if (!tree) throw new DeguError("SCENE_TREE_DISPOSED", "The scene tree was disposed.");
    try {
      return operation(tree);
    } catch (cause) {
      throw normalizeError(cause, "INVALID_TRANSFORM_2D");
    }
  }

  function requireNode(id: SceneNodeId): SceneNodeHandle {
    const node = nodes.get(id);
    if (!node) throw new DeguError("INVALID_SCENE_NODE_ID", "This scene tree has no node with that identifier.");
    return node;
  }

  return {
    addNode(local, parent) {
      return withTree((active) => {
        const parentHandle = parent === undefined ? undefined : requireNode(parent);
        const columns = encodeTransform2d(local);
        const handle = parentHandle ? active.add_child(columns, parentHandle) : active.add_root(columns);
        const id = {} as SceneNodeId;
        nodes.set(id, handle);
        return id;
      });
    },
    setLocalTransform(node, local) {
      withTree((active) => active.set_local_transform(requireNode(node), encodeTransform2d(local)));
    },
    worldTransform(node) {
      return withTree((active) => {
        const [a, b, c, d, tx, ty] = active.world_transform(requireNode(node));
        return [[a, b], [c, d], [tx, ty]];
      });
    },
    dispose() {
      const active = tree;
      tree = undefined;
      for (const node of nodes.values()) node.free();
      nodes.clear();
      active?.free();
    },
  };
}

/** Make a GPU-independent camera with the given visible world size at zoom 1. */
export async function createCamera2d(logicalSize: readonly [number, number]): Promise<Camera2d> {
  if (!isPair(logicalSize, (axis) => Number.isFinite(axis) && axis > 0)) {
    throw new DeguError("INVALID_CAMERA_2D", "Provide a positive finite XY logical size.");
  }
  const logical = Float64Array.from(logicalSize);
  const bridge = await loadBridge();
  return {
    frame(drawableSize, pose) {
      if (!isPair(drawableSize, isExtent) || !pose || !isPair(pose.center, Number.isFinite) ||
          !Number.isFinite(pose.zoom) || pose.zoom <= 0) {
        throw new DeguError("INVALID_CAMERA_2D", "Provide a drawable extent, a finite center and a positive finite zoom.");
      }
      try {
        const frame = bridge.frame_camera_2d(logical, Uint32Array.from(drawableSize),
          Float64Array.from(pose.center), pose.zoom);
        return frame ? wrapCameraFrame(frame) : undefined;
      } catch (cause) {
        throw normalizeError(cause, "INVALID_CAMERA_2D");
      }
    },
  };
}

function isPair(pair: unknown, valid: (component: number) => boolean): pair is readonly [number, number] {
  return Array.isArray(pair) && pair.length === 2 && valid(pair[0]) && valid(pair[1]);
}

function wrapCameraFrame(frame: BrowserCameraFrame): CameraFrame2d {
  let active: BrowserCameraFrame | undefined = frame;
  const [x, y, width, height] = frame.clip_rect();
  const [a, b, c, d, tx, ty] = frame.world_to_clip();

  function convert(
    point: readonly [number, number],
    operation: (active: BrowserCameraFrame, x: number, y: number) => Float64Array,
  ): readonly [number, number] {
    if (!active) throw new DeguError("CAMERA_FRAME_DISPOSED", "The camera frame was disposed.");
    if (!isPair(point, Number.isFinite)) {
      throw new DeguError("INVALID_CAMERA_2D", "Provide a finite XY point.");
    }
    try {
      const [x, y] = operation(active, ...point);
      return [x, y];
    } catch (cause) {
      throw normalizeError(cause, "INVALID_CAMERA_2D");
    }
  }

  return {
    clipRect: { origin: [x, y], size: [width, height] },
    worldToClip: [[a, b], [c, d], [tx, ty]],
    worldToPixel: (point) => convert(point, (frame, x, y) => frame.world_to_pixel(x, y)),
    pixelToWorld: (point) => convert(point, (frame, x, y) => frame.pixel_to_world(x, y)),
    zoomAt(point, zoom) {
      if (!Number.isFinite(zoom) || zoom <= 0) {
        throw new DeguError("INVALID_CAMERA_2D", "Provide a positive finite zoom.");
      }
      return { center: convert(point, (frame, x, y) => frame.zoom_at(x, y, zoom)), zoom };
    },
    dispose() {
      active?.free();
      active = undefined;
    },
  };
}

function validateColor(color: ClearColor): void {
  if (!Array.isArray(color) || color.length !== 4 ||
      ![...color].every((channel) => Number.isFinite(channel) && channel >= 0 && channel <= 1)) {
    throw new DeguError("INVALID_CLEAR_COLOR", "Provide four finite RGBA components between 0 and 1.");
  }
}

function isExtent(dimension: number): boolean {
  return Number.isInteger(dimension) && dimension >= 0 && dimension <= 0xffffffff;
}

function isTuple(values: unknown, length: number, valid: (value: number) => boolean): values is number[] {
  return Array.isArray(values) && values.length === length &&
    [...values].every((value) => typeof value === "number" && valid(value));
}

function isColor(value: unknown): boolean {
  return isTuple(value, 3, (channel) => channel >= 0 && channel <= 1);
}

function validateTriangleDisplay(display: TriangleDisplay): void {
  if (display !== "fill" && display !== "lines" && display !== "overlay") {
    throw new DeguError("INVALID_TRIANGLE_DISPLAY", "Expected fill, lines or overlay.");
  }
}

function isVertex(vertex: TriangleVertex): boolean {
  return !!vertex &&
    isTuple(vertex.position, 2, (value) => Number.isFinite(Math.fround(value))) &&
    isColor(vertex.color);
}

function validateTriangle(triangle: Triangle): void {
  if (triangle && typeof triangle === "object") {
    if ("colors" in triangle) {
      if (Array.isArray(triangle.colors) && triangle.colors.length === 3 &&
          [...triangle.colors].every(isColor)) return;
    } else if (Array.isArray(triangle.vertices) && triangle.vertices.length === 3 &&
        [...triangle.vertices].every(isVertex)) return;
  }
  throw new DeguError("INVALID_TRIANGLE", "Provide three RGB colors in [0, 1], with three finite float32 XY positions for explicit vertices.");
}

function encodeIndexedMesh(mesh: IndexedMeshData): [Float32Array, Float32Array, Uint32Array] {
  if (mesh && Array.isArray(mesh.vertices) && [...mesh.vertices].every(isVertex) &&
      Array.isArray(mesh.indices) && mesh.indices.length > 0 && mesh.indices.length % 3 === 0) {
    validateIndices(mesh.indices, mesh.vertices.length);
    return [
      Float32Array.from(mesh.vertices.flatMap((vertex) => vertex.position)),
      Float32Array.from(mesh.vertices.flatMap((vertex) => vertex.color)),
      Uint32Array.from(mesh.indices),
    ];
  }
  throw new DeguError("INVALID_INDEXED_MESH",
    "Provide finite XY/RGB vertices and a nonempty list of index triples.");
}

function validateIndices(indices: readonly number[], vertexCount: number): void {
  for (const [offset, index] of indices.entries()) {
    if (!isExtent(index) || index >= vertexCount) {
      throw new DeguError("INVALID_INDEXED_MESH",
        `Expected a u32 index in 0..${vertexCount} at offset ${offset}, received ${String(index)}.`);
    }
  }
}

function encodeTexturedMesh(mesh: TexturedMesh): [Float32Array, Uint32Array] {
  const finite = (value: number) => typeof value === "number" && Number.isFinite(Math.fround(value));
  if (!mesh || !Array.isArray(mesh.vertices) || ![...mesh.vertices].every((vertex) =>
    vertex && isPair(vertex.position, finite) && isPair(vertex.uv, finite)) ||
    !Array.isArray(mesh.indices) || mesh.indices.length === 0 || mesh.indices.length % 3 !== 0) {
    throw new DeguError("INVALID_INDEXED_MESH",
      "Provide finite XY/UV vertices and a nonempty list of index triples.");
  }
  validateIndices(mesh.indices, mesh.vertices.length);
  return [
    Float32Array.from(mesh.vertices.flatMap((vertex) => [...vertex.position, ...vertex.uv])),
    Uint32Array.from(mesh.indices),
  ];
}

function encodeTransform2d(
  transform: Transform2d,
  code: "INVALID_TRANSFORM_2D" | "INVALID_INSPECTION_2D" | "INVALID_COLLIDER_OVERLAY_2D" =
    "INVALID_TRANSFORM_2D",
): Float32Array {
  if (!Array.isArray(transform) || transform.length !== 3 ||
      ![...transform].every((column) =>
        isTuple(column, 2, (value) => Number.isFinite(Math.fround(value))))) {
    throw new DeguError(code, "Provide three XY columns with finite float32 coefficients.");
  }
  return Float32Array.from(transform.flat());
}

function resolveHandle<Id, Handle>(
  handles: Map<Id, Handle>,
  id: Id,
  code: "INVALID_MESH_ID" | "INVALID_PLACEMENT_ID" | "INVALID_SPRITE_IMAGE_ID",
): Handle {
  const handle = handles.get(id);
  if (handle === undefined) {
    const kind = code === "INVALID_MESH_ID" ? "mesh" :
      code === "INVALID_SPRITE_IMAGE_ID" ? "sprite image" : "placement";
    throw new DeguError(code, `This view has no ${kind} with that identifier.`);
  }
  return handle;
}

function encodeSpriteList(
  draws: readonly Sprite2d[],
  images: Map<SpriteImageId, number>,
  options: Uint32Array,
  values: Float32Array,
  offset: number,
): void {
  for (let i = 0; i < draws.length; i++) {
    const index = offset + i;
    const draw: Sprite2d = draws[i];
    if (!draw || !isColor(draw.tint) || typeof draw.flipX !== "boolean" ||
        (draw.alpha !== "blend" && draw.alpha !== "cutout") ||
        (draw.filter !== "nearest" && draw.filter !== "linear")) {
      throw new DeguError("INVALID_SPRITE", `Check tint, flipX, alpha and filter for sprite ${index}.`);
    }
    let region = [0, 0, 0, 0, 0];
    if (draw.region !== undefined) {
      const rect = draw.region;
      if (!rect || typeof rect !== "object" ||
          !isPair(rect.origin, isExtent) || !isPair(rect.size, isExtent)) {
        throw new DeguError("INVALID_SPRITE_REGION",
          `Provide a u32 pixel origin and size for sprite ${index} region.`);
      }
      region = [1, rect.origin[0], rect.origin[1], rect.size[0], rect.size[1]];
    }
    const key = resolveHandle(images, draw.image, "INVALID_SPRITE_IMAGE_ID");
    options.set([
      key, Number(draw.flipX), Number(draw.alpha === "cutout"), Number(draw.filter === "linear"),
      ...region,
    ], index * 9);
    values.set(encodeTransform2d(draw.transform), index * 9);
    values.set(draw.tint, index * 9 + 6);
  }
}

function encodeSprites(draws: readonly Sprite2d[], images: Map<SpriteImageId, number>): [Uint32Array, Float32Array] {
  if (!Array.isArray(draws)) throw new DeguError("INVALID_SPRITE", "Provide a sprite array.");
  const options = new Uint32Array(draws.length * 9);
  const values = new Float32Array(draws.length * 9);
  encodeSpriteList(draws, images, options, values, 0);
  return [options, values];
}

function encodeSpriteGroups(
  groups: readonly SpriteGroup2d[],
  images: Map<SpriteImageId, number>,
): [Uint32Array, Float32Array, Uint32Array, Float32Array] {
  if (!Array.isArray(groups)) {
    throw new DeguError("INVALID_SPRITE_GROUP", "Provide a sprite group array.");
  }
  const counts = new Uint32Array(groups.length);
  const grayscale = new Float32Array(groups.length);
  let total = 0;
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i];
    if (!group || typeof group !== "object" || Array.isArray(group) ||
        !Array.isArray(group.draws) || !isExtent(group.draws.length) ||
        typeof group.grayscale !== "number") {
      throw new DeguError("INVALID_SPRITE_GROUP",
        `Provide draws and a finite float32 grayscale in [0, 1] for group ${i}.`);
    }
    const value = Math.fround(group.grayscale);
    if (!Number.isFinite(value) || value < 0 || value > 1) {
      throw new DeguError("INVALID_SPRITE_GROUP",
        `Provide draws and a finite float32 grayscale in [0, 1] for group ${i}.`);
    }
    counts[i] = group.draws.length;
    grayscale[i] = value;
    total += group.draws.length;
  }
  const options = new Uint32Array(total * 9);
  const values = new Float32Array(total * 9);
  let offset = 0;
  for (const group of groups) {
    encodeSpriteList(group.draws, images, options, values, offset);
    offset += group.draws.length;
  }
  return [counts, grayscale, options, values];
}

const COLLIDER_OVERLAY_LIMIT = 256;

function finiteF32(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(Math.fround(value));
}

function encodeColliderOverlays(
  overlays: readonly ColliderOverlay2d[],
): [Uint32Array, Float32Array] {
  if (!Array.isArray(overlays) || overlays.length > COLLIDER_OVERLAY_LIMIT) {
    throw new DeguError("INVALID_COLLIDER_OVERLAY_2D",
      `Provide at most ${COLLIDER_OVERLAY_LIMIT} collider overlays.`);
  }
  const shapes = new Uint32Array(overlays.length);
  const values = new Float32Array(overlays.length * 8);
  const invalid = (index: number, detail: string) => new DeguError(
    "INVALID_COLLIDER_OVERLAY_2D",
    `Invalid collider overlay ${index}: ${detail}`,
  );
  for (let i = 0; i < overlays.length; i++) {
    const overlay = overlays[i];
    if (!overlay || typeof overlay !== "object" || Array.isArray(overlay) ||
        (overlay.shape !== "bounds" && overlay.shape !== "circle") ||
        !isPair(overlay.center, finiteF32)) {
      throw invalid(i, "provide shape bounds or circle with a finite float32 XY center.");
    }
    const color = overlay.color;
    if (!Array.isArray(color) || color.length !== 4 ||
        ![...color].every((channel) => finiteF32(channel) && channel >= 0 && channel <= 1 &&
          Math.fround(channel) >= 0 && Math.fround(channel) <= 1)) {
      throw invalid(i, "provide four linear RGBA components in [0, 1] as float32.");
    }
    const [cx, cy] = overlay.center.map(Math.fround) as [number, number];
    let kind: number;
    let width: number;
    let height: number;
    if (overlay.shape === "bounds") {
      if (!isPair(overlay.size, (value) => finiteF32(value) && Math.fround(value) > 0)) {
        throw invalid(i, "bounds size requires two positive finite float32 extents.");
      }
      const [sx, sy] = overlay.size.map(Math.fround) as [number, number];
      const halfX = Math.fround(sx * 0.5);
      const halfY = Math.fround(sy * 0.5);
      if (!(halfX > 0 && halfY > 0) ||
          ![Math.fround(cx - halfX), Math.fround(cx + halfX),
            Math.fround(cy - halfY), Math.fround(cy + halfY)].every(Number.isFinite)) {
        throw invalid(i, "bounds extents overflow or underflow float32.");
      }
      kind = 0;
      width = sx;
      height = sy;
    } else {
      if (!finiteF32(overlay.radius) || Math.fround(overlay.radius) <= 0) {
        throw invalid(i, "circle radius must be positive and finite in float32.");
      }
      const radius = Math.fround(overlay.radius);
      if (![Math.fround(cx - radius), Math.fround(cx + radius),
        Math.fround(cy - radius), Math.fround(cy + radius)].every(Number.isFinite)) {
        throw invalid(i, "circle extents overflow float32.");
      }
      kind = 1;
      width = radius;
      height = 0;
    }
    shapes[i] = kind;
    values.set([
      cx, cy, width, height,
      Math.fround(color[0]), Math.fround(color[1]),
      Math.fround(color[2]), Math.fround(color[3]),
    ], i * 8);
  }
  return [shapes, values];
}

/** Return a regular polygon mesh centered at XY zero. A positive inner radius leaves a hole. */
export async function createCircle(options: CircleOptions): Promise<IndexedMeshData> {
  if (!options || typeof options !== "object") {
    throw new DeguError("INVALID_CIRCLE", "Provide a circle descriptor.");
  }
  const { radius, innerRadius = 0, sides, color } = options;
  if (typeof radius !== "number" || typeof innerRadius !== "number" ||
      !Number.isFinite(Math.fround(radius)) || !Number.isFinite(Math.fround(innerRadius)) ||
      innerRadius < 0 || Math.fround(radius) <= Math.fround(innerRadius) ||
      !isExtent(sides) || sides < 3 || !isColor(color)) {
    throw new DeguError("INVALID_CIRCLE", "Provide at least three sides, finite radii with 0 <= inner radius < radius, and RGB in [0, 1].");
  }
  const rgb: VertexColor = [...color];
  const { circle_mesh } = await loadBridge();
  try {
    const [positions, indices] = circle_mesh(radius, innerRadius, sides, ...rgb) as [Float32Array, Uint32Array];
    const vertices: TriangleVertex[] = [];
    for (let index = 0; index < positions.length; index += 2) {
      vertices.push({ position: [positions[index], positions[index + 1]], color: [...rgb] });
    }
    return { vertices, indices: Array.from(indices) };
  } catch (cause) {
    throw normalizeError(cause, "INVALID_CIRCLE");
  }
}

/** Generate a centered, axis-aligned indexed mesh with counterclockwise triangles.
 * Width and height are full extents in XY units. A GPU view is unnecessary.
 * @throws {DeguError} `INVALID_INDEXED_MESH` for invalid descriptors.
 */
export async function createRectangle(options: RectangleOptions): Promise<IndexedMeshData> {
  if (!options || typeof options !== "object") {
    throw new DeguError("INVALID_INDEXED_MESH", "Provide a rectangle descriptor.");
  }
  const { width, height, colors, diagonal } = options;
  if (typeof width !== "number" || typeof height !== "number" ||
      !Number.isFinite(Math.fround(width)) || !Number.isFinite(Math.fround(height)) ||
      width <= 0 || height <= 0 ||
      !Array.isArray(colors) || colors.length !== 4 || ![...colors].every(isColor) ||
      (diagonal !== "top-left-to-bottom-right" && diagonal !== "bottom-left-to-top-right")) {
    throw new DeguError("INVALID_INDEXED_MESH",
      "Provide positive finite float32 dimensions, four RGB colors in [0, 1], and a quad diagonal.");
  }
  const cornerColors = colors.map((color): VertexColor => [...color]);
  const { rectangle_mesh } = await loadBridge();
  try {
    const [positions, indices] = rectangle_mesh(width, height, Float32Array.from(cornerColors.flat()),
      diagonal === "bottom-left-to-top-right") as [Float32Array, Uint32Array];
    const vertices = cornerColors.map((color, index): TriangleVertex => ({
      position: [positions[2 * index], positions[2 * index + 1]], color,
    }));
    return { vertices, indices: Array.from(indices) };
  } catch (cause) {
    throw normalizeError(cause, "INVALID_INDEXED_MESH");
  }
}

function encodeVirtualGamepadConfig(config: VirtualGamepadConfig): Float32Array {
  const invalid = (detail: string) => new DeguError(
    "INVALID_VIRTUAL_GAMEPAD_CONFIG",
    `Invalid virtual gamepad configuration: ${detail}`,
  );
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    throw invalid("provide a configuration object or null.");
  }
  const {
    boardSize, joystickCenter, joystickRadius, knobRadius, deadZone,
    buttonCenter, buttonRadius, palette,
  } = config;
  const pair = (value: unknown) => isPair(value, finiteF32);
  const color = (value: unknown) => Array.isArray(value) && value.length === 4 &&
    [...value].every((channel) => finiteF32(channel) && Math.fround(channel) >= 0 &&
      Math.fround(channel) <= 1 && channel >= 0 && channel <= 1);
  if (!pair(boardSize) || !pair(joystickCenter) || !finiteF32(joystickRadius) ||
      !finiteF32(knobRadius) || !finiteF32(deadZone) || !pair(buttonCenter) ||
      !finiteF32(buttonRadius) || !palette || typeof palette !== "object" || Array.isArray(palette) ||
      !color(palette.base) || !color(palette.knob) || !color(palette.knobActive) ||
      !color(palette.button) || !color(palette.buttonActive)) {
    throw invalid("provide finite float32 geometry and linear RGBA palette entries in [0, 1].");
  }
  return Float32Array.from([
    ...boardSize, ...joystickCenter, joystickRadius, knobRadius, deadZone,
    ...buttonCenter, buttonRadius,
    ...palette.base, ...palette.knob, ...palette.knobActive,
    ...palette.button, ...palette.buttonActive,
  ].map(Math.fround));
}

function encodeVirtualGamepadChanges(
  events: readonly TouchInputEvent[],
): [Uint32Array, Int32Array, Float64Array] {
  const kinds: number[] = [];
  const ids: number[] = [];
  const positions: number[] = [];
  for (const event of Array.isArray(events) ? events : []) {
    if (!event || typeof event !== "object" ||
        typeof event.id !== "number" || !Number.isInteger(event.id) ||
        event.id < -0x80000000 || event.id > 0x7fffffff) {
      continue;
    }
    switch (event.type) {
      case "start":
      case "move":
        if (!isPair(event.position, (value) => typeof value === "number" && Number.isFinite(value))) {
          continue;
        }
        kinds.push(event.type === "start" ? 0 : 1);
        ids.push(event.id);
        positions.push(event.position[0], event.position[1]);
        break;
      case "end":
        kinds.push(2);
        ids.push(event.id);
        positions.push(0, 0);
        break;
      case "cancel":
        kinds.push(3);
        ids.push(event.id);
        positions.push(0, 0);
        break;
    }
  }
  return [Uint32Array.from(kinds), Int32Array.from(ids), Float64Array.from(positions)];
}

/** Create an empty view on a WebGPU canvas. The host schedules draws and owns the canvas. */
export async function createView(canvas: HTMLCanvasElement, clearColor: ClearColor): Promise<VirtualGamepadView> {
  validateColor(clearColor);
  const initialColor: ClearColor = [...clearColor];
  if (!globalThis.navigator || !("gpu" in navigator) || !navigator.gpu) {
    throw new DeguError("GPU_UNAVAILABLE", "Use a WebGPU-capable browser on localhost or HTTPS.");
  }

  let view: CanvasView | undefined;
  try {
    const { CanvasView } = await loadBridge();
    view = await CanvasView.mount(canvas);
    view.set_clear_color(...initialColor);
  } catch (cause) {
    view?.free();
    throw normalizeError(cause, "SURFACE_ERROR");
  }

  const meshes = new Map<MeshId, MeshHandle>();
  const placements = new Map<PlacementId, PlacementHandle>();
  const spriteImages = new Map<SpriteImageId, number>();
  let pendingTexture: symbol | undefined;

  function withView<Result>(operation: (mounted: CanvasView) => Result): Result {
    if (!view) throw new DeguError("VIEW_DISPOSED", "The canvas view was disposed.");
    try {
      return operation(view);
    } catch (cause) {
      throw normalizeError(cause, "SURFACE_ERROR");
    }
  }

  return {
    setControlPanel(panel) {
      withView((mounted) => {
        if (panel === null) return mounted.clear_control_panel();
        if (!panel || typeof panel.title !== "string" || !Array.isArray(panel.widgets)) {
          throw new DeguError("INVALID_CONTROLS", "Provide a panel title and widget list.");
        }
        mounted.set_control_panel(panel.title, encodeControls(panel.widgets));
      });
    },
    setControlValue(key, value) {
      withView((mounted) => {
        if (typeof key !== "string") {
          throw new DeguError("INVALID_CONTROLS", "Provide a control key.");
        }
        mounted.set_control_value(key, encodeControls(value));
      });
    },
    updateControls(events, pixelsPerPoint) {
      return withView((mounted) => JSON.parse(mounted.update_controls(
        encodeControls(events), pixelsPerPoint)) as ControlsUpdate);
    },
    setSceneClip(rect) {
      withView((mounted) => {
        if (rect === null) return mounted.clear_scene_clip();
        if (!rect || !isPair(rect.origin, isExtent) || !isPair(rect.size, isExtent)) {
          throw new DeguError("INVALID_SCENE_CLIP", "Provide a drawable-pixel origin and size.");
        }
        mounted.set_scene_clip(...rect.origin, ...rect.size);
      });
    },
    setTransform2d(transform) {
      withView((mounted) => mounted.set_transform_2d(encodeTransform2d(transform)));
    },
    setInspection2d(options) {
      withView((mounted) => {
        if (options === null) {
          mounted.clear_inspection_2d();
          return;
        }
        if (!options || typeof options !== "object" || Array.isArray(options)) {
          throw new DeguError("INVALID_INSPECTION_2D", "Provide a 2D inspection descriptor or null.");
        }
        const { localAxes = false, worldAxes = false, axisLength = 1, grid,
          worldToClip = [[1, 0], [0, 1], [0, 0]] } = options;
        if (typeof localAxes !== "boolean" || typeof worldAxes !== "boolean" || typeof axisLength !== "number" ||
            (grid !== undefined && (!grid || typeof grid !== "object" ||
              typeof grid.halfExtent !== "number" || typeof grid.spacing !== "number"))) {
          throw new DeguError("INVALID_INSPECTION_2D", "Provide boolean axis visibility and numeric lengths.");
        }
        mounted.set_inspection_2d(encodeTransform2d(worldToClip, "INVALID_INSPECTION_2D"),
          localAxes, worldAxes, axisLength, grid?.halfExtent, grid?.spacing);
      });
    },
    registerMesh(mesh) {
      return withView((mounted) => {
        const handle = mounted.register_mesh(...encodeIndexedMesh(mesh));
        const id = Object.freeze({}) as MeshId;
        meshes.set(id, handle);
        return id;
      });
    },
    releaseMesh(mesh) {
      withView((mounted) => {
        const handle = resolveHandle(meshes, mesh, "INVALID_MESH_ID");
        mounted.release_mesh(handle);
        meshes.delete(mesh);
        handle.free();
      });
    },
    addPlacement(mesh, transform) {
      return withView((mounted) => {
        const handle = mounted.add_placement(
          resolveHandle(meshes, mesh, "INVALID_MESH_ID"),
          encodeTransform2d(transform),
        );
        const id = Object.freeze({}) as PlacementId;
        placements.set(id, handle);
        return id;
      });
    },
    setPlacementTransform2d(placement, transform) {
      withView((mounted) => {
        mounted.set_placement_transform_2d(
          resolveHandle(placements, placement, "INVALID_PLACEMENT_ID"),
          encodeTransform2d(transform),
        );
      });
    },
    removePlacement(placement) {
      withView((mounted) => {
        const handle = resolveHandle(placements, placement, "INVALID_PLACEMENT_ID");
        mounted.remove_placement(handle);
        placements.delete(placement);
        handle.free();
      });
    },
    setTriangleDisplay(display) {
      withView((mounted) => {
        validateTriangleDisplay(display);
        mounted.set_triangle_display(display);
      });
    },
    setGuideDisplay(display) {
      withView((mounted) => {
        validateTriangleDisplay(display);
        mounted.set_guide_display(display);
      });
    },
    setTriangleDisplayOverride(display) {
      withView((mounted) => {
        if (display !== null) validateTriangleDisplay(display);
        mounted.set_triangle_display_override(display);
      });
    },
    setIndexedMesh(mesh) {
      withView((mounted) => {
        if (mesh && typeof mesh === "object" && "colors" in mesh) {
          if (!Array.isArray(mesh.colors) || mesh.colors.length !== 4 ||
              ![...mesh.colors].every(isColor) ||
              (mesh.diagonal !== "top-left-to-bottom-right" && mesh.diagonal !== "bottom-left-to-top-right")) {
            throw new DeguError("INVALID_INDEXED_MESH", "Provide four RGB colors and a valid quad diagonal.");
          }
          mounted.set_quad(Float32Array.from(mesh.colors.flat()), mesh.diagonal === "bottom-left-to-top-right");
        } else {
          mounted.set_indexed_mesh(...encodeIndexedMesh(mesh));
        }
        pendingTexture = undefined;
      });
    },
    registerSpriteImage(bytes) {
      return withView((mounted) => {
        if (!(bytes instanceof Uint8Array)) {
          throw new DeguError("INVALID_TEXTURE", "Expected encoded image bytes.");
        }
        const key = mounted.register_sprite_image(bytes);
        const id = Object.freeze({}) as SpriteImageId;
        spriteImages.set(id, key);
        return id;
      });
    },
    setSprites(draws) {
      withView((mounted) => mounted.set_sprites(...encodeSprites(draws, spriteImages)));
    },
    setSpriteGroups(groups) {
      withView((mounted) => {
        mounted.set_sprite_groups(...encodeSpriteGroups(groups, spriteImages));
      });
    },
    releaseSpriteImage(image) {
      withView((mounted) => {
        mounted.release_sprite_image(resolveHandle(spriteImages, image, "INVALID_SPRITE_IMAGE_ID"));
        spriteImages.delete(image);
      });
    },
    setColliderOverlays2d(worldToClip, overlays) {
      withView((mounted) => {
        const columns = encodeTransform2d(worldToClip, "INVALID_COLLIDER_OVERLAY_2D");
        const [shapes, values] = encodeColliderOverlays(overlays);
        mounted.set_collider_overlays_2d(columns, shapes, values);
      });
    },
    setVirtualGamepad(config) {
      withView((mounted) => {
        if (config === null) return mounted.clear_virtual_gamepad();
        mounted.set_virtual_gamepad(encodeVirtualGamepadConfig(config));
      });
    },
    setVirtualGamepadVisible(visible) {
      withView((mounted) => mounted.set_virtual_gamepad_visible(visible));
    },
    updateVirtualGamepad(changes) {
      return withView((mounted) => {
        const [kinds, ids, positions] = encodeVirtualGamepadChanges(changes);
        const [x, y, buttonDown] = mounted.update_virtual_gamepad(
          kinds, ids, positions,
        ) as [number, number, boolean];
        return { direction: [x, y] as const, buttonDown };
      });
    },
    async loadTexture(mesh, source) {
      const geometry = withView(() => encodeTexturedMesh(mesh));
      if (!(source instanceof Uint8Array) && typeof source !== "function") {
        throw new DeguError("INVALID_TEXTURE", "Provide encoded image bytes or an async source.");
      }
      const revision = Symbol();
      pendingTexture = revision;
      try {
        let bytes: Uint8Array;
        try {
          bytes = typeof source === "function" ? await source() : await source;
        } catch (cause) {
          if (pendingTexture !== revision) return false;
          throw new DeguError("TEXTURE_LOAD_FAILED", "Could not acquire the texture bytes.", { cause });
        }
        if (pendingTexture !== revision) return false;
        if (!(bytes instanceof Uint8Array)) {
          throw new DeguError("INVALID_TEXTURE", "Expected encoded image bytes.");
        }
        withView((mounted) => mounted.set_textured_mesh(...geometry, bytes));
        return true;
      } finally {
        if (pendingTexture === revision) pendingTexture = undefined;
      }
    },
    setTextureSampling(sampling) {
      withView((mounted) => {
        if (!sampling || !["clamp", "repeat"].includes(sampling.address) ||
            !["nearest", "linear"].includes(sampling.filter)) {
          throw new DeguError("INVALID_TEXTURE", "Provide a texture address mode and filter.");
        }
        mounted.set_texture_sampling(sampling.address === "repeat", sampling.filter === "linear");
      });
    },
    setTextureColorSpace(colorSpace) {
      withView((mounted) => {
        if (colorSpace !== "srgb" && colorSpace !== "linear") {
          throw new DeguError("INVALID_TEXTURE", "Provide an sRGB or linear texture color space.");
        }
        mounted.set_texture_color_space(colorSpace === "srgb");
      });
    },
    setTextureUvScale(scale) {
      withView((mounted) => {
        if (!isPair(scale, (value) => typeof value === "number" && Number.isFinite(Math.fround(value)))) {
          throw new DeguError("INVALID_TEXTURE_UV_SCALE", "Provide two finite float32 UV scale components.");
        }
        mounted.set_texture_uv_scale(...scale);
      });
    },
    setTexturePairMesh(mesh, a, b) {
      withView((mounted) => {
        const geometry = encodeTexturedMesh(mesh);
        if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array)) {
          throw new DeguError("INVALID_TEXTURE", "Provide encoded PNG or JPEG bytes for both texture slots.");
        }
        mounted.set_texture_pair_mesh(...geometry, a, b);
        pendingTexture = undefined;
      });
    },
    setTexturePairSampling(slot, sampling) {
      withView((mounted) => {
        if ((slot !== "a" && slot !== "b") || !sampling ||
            !["clamp", "repeat"].includes(sampling.address) ||
            !["nearest", "linear"].includes(sampling.filter)) {
          throw new DeguError("INVALID_TEXTURE", "Provide texture slot a or b with an address mode and filter.");
        }
        mounted.set_texture_pair_sampling(slot, sampling.address === "repeat", sampling.filter === "linear");
      });
    },
    setTexturePairParameters(parameters) {
      withView((mounted) => {
        if (!parameters || typeof parameters !== "object") {
          throw new DeguError("INVALID_TEXTURE_PAIR_PARAMETERS", "Provide split or blend texture pair parameters.");
        }
        if (parameters.mode === "split") {
          if (!isExtent(parameters.x)) {
            throw new DeguError("INVALID_TEXTURE_PAIR_PARAMETERS",
              "Provide a split column as a nonnegative integer u32.");
          }
          mounted.set_texture_pair_split(parameters.x);
          return;
        }
        if (parameters.mode === "blend") {
          const { weight } = parameters;
          if (typeof weight !== "number" || !Number.isFinite(weight) || weight < 0 || weight > 1) {
            throw new DeguError("INVALID_TEXTURE_PAIR_PARAMETERS",
              "Provide a finite blend weight between 0 and 1.");
          }
          mounted.set_texture_pair_blend(weight);
          return;
        }
        throw new DeguError("INVALID_TEXTURE_PAIR_PARAMETERS", "Provide split or blend texture pair parameters.");
      });
    },
    setUvDistortionMesh(mesh, color, noise) {
      withView((mounted) => {
        const geometry = encodeTexturedMesh(mesh);
        if (!(color instanceof Uint8Array) || !(noise instanceof Uint8Array)) {
          throw new DeguError("INVALID_TEXTURE",
            "Provide encoded PNG or JPEG bytes for the color and noise textures.");
        }
        mounted.set_uv_distortion_mesh(...geometry, color, noise);
        pendingTexture = undefined;
      });
    },
    setUvDistortionParameters(parameters) {
      withView((mounted) => {
        if (!parameters || typeof parameters !== "object" || Array.isArray(parameters) ||
            typeof parameters.noiseEnabled !== "boolean") {
          throw new DeguError("INVALID_UV_DISTORTION_PARAMETERS",
            "Provide UV distortion strength, phase and noiseEnabled.");
        }
        const validStrength = (value: number) => typeof value === "number" &&
          Number.isFinite(Math.fround(value)) && Math.fround(value) >= 0 && Math.fround(value) <= 1;
        const validPhase = (value: number) => typeof value === "number" &&
          Number.isFinite(Math.fround(value)) && Math.fround(value) >= 0 && Math.fround(value) < 1;
        if (!isPair(parameters.strength, validStrength) || !isPair(parameters.phase, validPhase)) {
          throw new DeguError("INVALID_UV_DISTORTION_PARAMETERS",
            "Provide finite float32 strength in [0, 1] and phase in [0, 1).");
        }
        mounted.set_uv_distortion_parameters(
          Math.fround(parameters.strength[0]), Math.fround(parameters.strength[1]),
          Math.fround(parameters.phase[0]), Math.fround(parameters.phase[1]),
          parameters.noiseEnabled,
        );
      });
    },
    async applyFragmentMaterial(mesh, source) {
      const active = view;
      if (!active) throw new DeguError("VIEW_DISPOSED", "The canvas view was disposed.");
      if (typeof source !== "string") {
        throw new TypeError("Provide editable WGSL source text.");
      }
      const [vertices, indices] = withView(() => encodeTexturedMesh(mesh));
      const preparation: WasmFragmentMaterialPreparation = withView((mounted) =>
        mounted.begin_fragment_material_preparation(vertices, indices, source));
      try {
        try {
          await preparation.prepare();
        } catch (cause) {
          throw normalizeError(cause, "SURFACE_ERROR");
        }
        if (view !== active) return { status: "superseded" };
        const raw = withView((mounted) =>
          JSON.parse(mounted.accept_fragment_material(preparation)) as unknown);
        const result = parseFragmentMaterialResult(raw);
        if (result.status === "installed") pendingTexture = undefined;
        return result;
      } finally {
        preparation.free();
      }
    },
    setFragmentMaterialParameters(parameters) {
      withView((mounted) => {
        if (!parameters || typeof parameters !== "object" || Array.isArray(parameters) ||
            typeof parameters.split !== "number") {
          throw new DeguError("INVALID_FRAGMENT_MATERIAL_PARAMETERS",
            "Provide a finite float32 split between 0 and 1.");
        }
        const split = Math.fround(parameters.split);
        if (!Number.isFinite(split) || split < 0 || split > 1) {
          throw new DeguError("INVALID_FRAGMENT_MATERIAL_PARAMETERS",
            "Provide a finite float32 split between 0 and 1.");
        }
        mounted.set_fragment_material_parameters(split);
      });
    },
    setGuideMesh(mesh) {
      withView((mounted) => {
        if (mesh === null) {
          mounted.clear_guide_mesh();
        } else {
          mounted.set_guide_mesh(...encodeIndexedMesh(mesh));
        }
      });
    },
    setTriangle(triangle) {
      withView((mounted) => {
        validateTriangle(triangle);
        if ("colors" in triangle) {
          mounted.set_triangle(Float32Array.from(triangle.colors.flat()));
        } else {
          mounted.set_triangle(
            Float32Array.from(triangle.vertices.flatMap((vertex) => vertex.color)),
            Float32Array.from(triangle.vertices.flatMap((vertex) => vertex.position)),
          );
        }
        pendingTexture = undefined;
      });
    },
    setClearColor(color) {
      withView((mounted) => {
        validateColor(color);
        mounted.set_clear_color(...color);
      });
    },
    resize(width, height) {
      withView((mounted) => {
        if (!isExtent(width) || !isExtent(height)) {
          throw new DeguError("INVALID_SIZE", "Provide nonnegative integer pixel dimensions within the u32 range.");
        }
        mounted.resize(width, height);
      });
    },
    drawableSize() {
      return withView((mounted) => mounted.drawable_size() as [number, number]);
    },
    draw() {
      withView((mounted) => mounted.draw());
    },
    dispose() {
      const mounted = view;
      view = undefined;
      pendingTexture = undefined;
      for (const handle of placements.values()) handle.free();
      for (const handle of meshes.values()) handle.free();
      placements.clear();
      meshes.clear();
      spriteImages.clear();
      mounted?.free();
    },
  };
}
