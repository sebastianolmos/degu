# Learning path

Generated from [plan.json](plan.json). Read [the guide](README.md) before choosing work. Each row specifies a planned observation. See [dependencies](capabilities.md).

## 01 · Foundations and inspection

| Step | Role | Demonstration or milestone | Tags | Acceptance |
|---|---|---|---|---|
| 001 | H · HST1 | Surface lifecycle | window, web | Change window and canvas clear color. Minimize, restore and simulate missing adapter with actionable diagnostics. |
| 002 | D · GEO1 | RGB triangle | 2D, color | Change all three colors. Compare the primitive with three explicit unindexed vertices. |
| 003 | D · GEO2 | Indexed quad | 2D, mesh | Swap diagonals with four vertices and six indices. Compare the primitive and reject an invalid index. |
| 004 | D · DBG1 | Triangle edges | 2D, debug | Switch fill, lines and overlay. The diagonal must follow indices on the web too. |
| 005 | H · HST2 | Isolated consumers | web, integration | Reuse 003 in a clean Cargo project and an npm tarball consumer. Check types, Wasm under a subpath, colors and draw order. |
| 006 | D · SCN1 | Pivot | 2D, scene | Translate with arrows and pause rotation. Reverse operation order and show the pivot shift. |
| 007 | D · SCN2 | Four clocks | 2D, scene | Animate four objects sharing two meshes with scale, rotation and shear. Freeze one and check for overwritten uniforms. |
| 008 | D · GEO3 | Planar primitives | 2D, mesh | Vary segments and size. Toggle solid and vertex colors. Inspect closure and winding in wireframe. |
| 009 | D · DBG2 | Local and world axes | 2D, debug | Toggle local and world XY axes. Adjust length and spacing. Move the figure against a stationary white grid. |
| 010 | H · HST3 | Input recovery | web, input | Drag with a modifier, lose focus and release outside. Repeat after scroll, density changes and resize. Check for stuck keys. |
| 011 | D · CAM1 | Orthographic view | 2D, camera | Pan, zoom at the cursor and reset. Fit a logical 600×900 area into a wide viewport without distorting circles. |
| 012 | H · UI1 | Minimal inspector | UI, web | Change position, tint and wireframe via slider, picker, button and checkbox. Drag outside without moving the camera. Allow external DOM controls. |
| 013 | H · HST4 | Independent clocks | time, debug | Switch delta and fixed steps. Pause simulation with live UI. Vary draw rate and show steps/s, FPS and milliseconds. |

## 02 · Sprites and composition

| Step | Role | Demonstration or milestone | Tags | Acceptance |
|---|---|---|---|---|
| 014 | D · TEX1 | Texture sampling | 2D, resources | Decode JPEG and PNG to RGBA. Sweep UV from 0 to 2, repeat/clamp and nearest/linear. Check orientation and color versus data. |
| 015 | D · TEX2 | Sprites and alpha | 2D, alpha | Swap two sprites and flip one while oscillating over tiled ground. Compare clean edges, cutout and blending. |
| 016 | D · SCN3 | Scene tree | 2D, scene | Move a parent, spin wheels and locate a child. Share geometry and synchronize angles across independently positioned instances. |
| 017 | E · ORB | Moon orbit | 2D, scene | Change planet rotation and scale while preserving lunar orbit radius. |
| 018 | D · MAT1 | Two samplers | 2D, shader | Move a pixel boundary, then blend continuously. Preserve independent filtering. |
| 019 | E · UV | Water on a quad | 2D, shader | Adjust strength and speed of two UV offsets. Compare noise on/off with fixed quad edges. |
| 020 | D · MAT2 | Fragment lab | shader, UI | Change a parameter without recompiling. Introduce a shader error and preserve the last valid material. |
| 021 | D · SPR1 | Atlas playback | 2D, animation | Switch sheets and separate frames, looping and one-shot. Pause independent frame rates. Fire completion once. Use one texture per sheet. |
| 022 | D · SPR2 | Scrolling layers | 2D, scene | Recycle backgrounds at three speeds without gaps. Interleave actors under fixed indicators. |
| 023 | D · DBG3 | Collision circles | 2D, debug | Toggle sprite bounds and translucent physical circles. Resize and compare against contact computed by the demo. |
| 024 | D · MAT3 | Grayscale transition | 2D, shader | Over one second average RGB for world and HUD, preserving alpha. Draw an animated color banner afterward without recompiling or capturing. |
| 025 | H · HST5 | Concurrent touches | web, input | Hold joystick and button together. Cancel one pointer independently and compare keyboard actions. |
| 026 | P · P1 | Space War | 2D, port | At 2:3 compare layers, rates, pause, three lives, invulnerability, explosion, grayscale, banner, victory and Tab. Restart and touch controls are enhancements. |
| 027 | H · HST6 | Mount lifecycle | web, integration | Mount and unmount 30 times. Check steady listeners, clocks, resource counts and memory after warmup. |

## 03 · Planar geometry and UI

| Step | Role | Demonstration or milestone | Tags | Acceptance |
|---|---|---|---|---|
| 028 | D · GEO4 | Editable curves | 2D, curves | Drag Hermite endpoints and tangents or Bézier controls. Optionally compare Catmull–Rom. Revisit in 3D with orbit. |
| 029 | E · SIL | Vehicle silhouette | 2D, curves | Sample Hermite and Bézier on CPU. Toggle outline and chassis, steer past alpha obstacles. Add circle overlays to the original contact test. |
| 030 | D · TXT1 | Text atlas | 2D, text | Compare bitmap and rasterized fonts. Update clock, color and scale. Verify advance and supported accents. |
| 031 | H · UI2 | Interactive cards | UI, web | Toggle portraits, borders, fill, transparency, rounded corners and gradient titles. Select an image and update details without click-through. |
| 032 | H · UI3 | Application flow | UI, web | Start with invalid integer input, correct it, select, finish and return. Keep drawing. Start audio by gesture and stop on exit. Use DOM or existing controls. |
| 033 | P · P4 | Final Reality | 2D, port | Compare menu, combat, cards, inventory, targeting, victory and defeat at 1000×740. Include creator and music for full parity. Turns and audio stay external. Custom shaders and hover optional. |

## 04 · 3D geometry and parametric consumers

| Step | Role | Demonstration or milestone | Tags | Acceptance |
|---|---|---|---|---|
| 034 | D · DEP1 | Depth and culling | 3D, debug | Reverse cube order with always and less tests. Toggle culling, wireframe, blue Z and XZ or XY grid. |
| 035 | D · CAM2 | Orbit projection | 3D, camera | Vary near, far, FOV, pan and zoom. Compare Y-up and Z-up with depth 0–1. Revisit curves in 3D. |
| 036 | D · GEO5 | Atlas cube | 3D, mesh | Rotate about an arbitrary axis. Compare 24 indexed and 36 expanded vertices. Check orientation of six atlas faces. |
| 037 | H · CAM3 | Free camera | 3D, input | Capture pointer by gesture, move, change FOV and release for UI. Switch to orbit without jumps. |
| 038 | E · HIE | Vehicle hierarchy | 3D, scene | Move two vehicles sharing meshes. Spin wheels locally. Inspect poses from both cameras. |
| 039 | D · GEO6 | Rotational solids | 3D, mesh | Vary segments. Inspect poles and seams. Tilt orbit and track a satellite with body-fixed axes. |
| 040 | D · SPR3 | 3D plus HUD | 3D, HUD | Move behind a cube. Crosshair and alpha sprite remain in front without clearing color. |
| 041 | D · LIT1 | Lighting and normals | 3D, lighting | Scale nonuniformly and show normals. Compare Lambert, flat, Gouraud and Phong with attenuated point light and unlit marker. |
| 042 | D · GEO7 | Dynamic mesh | 3D, dynamic | From TS update positions and normals with fixed indices. Replace topology at new resolution. Reject NaN, incomplete UV and invalid indices without losing previous mesh. |
| 043 | E · TUB | Parametric tube | 3D, dynamic | Vary aperture, radius and advance. Light the seam. Inspect winding and normals across resolutions. Measure slider latency and live resources. |
| 044 | N · N2 | Raup shells | 3D, external | Install in an independent TS app, adjust four parameters and orbit the whole tube. Measure generation, upload and draw separately. |
| 045 | D · CAM4 | Ray picking | 3D, input | Mark nearest tube triangle under cursor before and after resize. Demo computes intersection. |

## 05 · Materials and tracking

| Step | Role | Demonstration or milestone | Tags | Acceptance |
|---|---|---|---|---|
| 046 | D · TEX3 | Mip levels | preprocessing, texture | Move identical objects away. Compare bilinear without mips, nearest mip and trilinear filtering with level tints. |
| 047 | D · MAT4 | Color transfer | 3D, color | Compare linear ramp, single and double conversion. Vary light falloff independently. |
| 048 | D · LIT2 | Phong and Blinn | 3D, lighting | Adjust per-object gloss, color and coefficients with UI focus. Compare grazing highlights. |
| 049 | D · LIT3 | Lighting maps | 3D, lighting | Change maps on shared geometry. Compare textured flat, Gouraud and Phong. Isolate highlights. |
| 050 | D · LIT4 | Light types | 3D, lighting | Switch sources, constant, linear and quadratic attenuation and camera-bound hard or soft cone. Preserve unlit objects. |
| 051 | E · SPL | Closed Hermite track | 3D, curves | Compare chord-based, uniform and arc spacing. Draw tangent, normal and corrected binormal around a full lap. |
| 052 | E · RIB | Banked ribbon | 3D, curves | Generate banking, repeated UV and underside. Add separate finish line. Inspect seam and thickness in slow motion. |
| 053 | D · MAT5 | Body panels | 3D, material | Texture panels independently. Compare lit and unlit vehicles. Add fixed alpha quads and hierarchical propellers. |
| 054 | D · ENV1 | Sky layouts | 3D, sky | Walk beyond cube radius. Compare six images and cross layout for orientation, seams and depth with view translation removed. |
| 055 | E · MAP | Minimap | 3D, HUD | Switch five views. Oscillate track with stable HUD. Overlay reduced path, two markers, digits and rank without render-to-texture. |
| 056 | P · P2 | Crazy Racer | 3D, port | Validate 17 nodes and banking, driving, rival, seamless finish, lap, rank, turbines, clouds and five 16:9 views. Center sky. No OBJ or font prerequisite. |

## 06 · Models, lighting and collision displays

| Step | Role | Demonstration or milestone | Tags | Acceptance |
|---|---|---|---|---|
| 057 | H · IO1 | OFF solids | preprocessing, mesh | Open flat and smooth solids. Reverse a face and show its normal. Allow offline mesh conversion. |
| 058 | E · TMP | Temple | 3D, lighting | Orbit temple and forest with point light, axes and animated sphere. Inspect roof, pivots and near clipping. |
| 059 | H · IO2 | OBJ and MTL | preprocessing, resources | Try v/vt/vn and v//vn, missing normals, shared diffuse material and missing texture. Substitute an available model for C9's absent backpack. Toggle unlit and Gouraud. |
| 060 | D · LIT5 | Ten lights | 3D, lighting | Combine three directional, three point and four spot lights. Toggle individually and test advertised limit. Add four moving points preset. |
| 061 | E · AIR | Aircraft | 3D, lighting | Load orange OFF plane and cross sky. Traverse temple with four moving lights and markers. Compare A3 orbit. |
| 062 | D · DBG4 | Contact and jump | 3D, debug | Draw green physical AABBs and red player. Walk, slide and jump in demo. Compare original single light with four-light regression and manual versus automatic bounds. |
| 063 | D · DBG5 | Frustum inspection | 3D, debug | Freeze simulation, save camera and orbit its twelve yellow edges. Test Z-up, gray XY grid from −100 to 100 by 5 and RGB axes of length 100. |
| 064 | D · DEP2 | Transparency order | 3D, alpha | Compare fixed and far-to-near center sorting. Toggle depth writes with testing active, cut out vegetation and expose intersecting-plane artifacts. |
| 065 | D · ENV2 | Static cubemap | 3D, sky | Compare atlas and cube texture. Orbit a reflective sphere and move another object. Only stored content appears in reflections. |
| 066 | D · DEP3 | Selection outline | 3D, debug | Select, mark and expand a model without filling its interior. Toggle normal occlusion and outline visible through obstacles. |
| 067 | E · CEL | Cel shading | 3D, shader | Vary band count with and without outlines to isolate both effects. |
| 068 | H · VOL1 | Volume data | preprocessing, volume | Load a converted NPY array. Verify dimensions, axes, extrema, one known cell and top slice. Keep solver external. |
| 069 | E · ISO | Exposed faces | 3D, volume | Apply ±2 °C and emit only exposed faces. Two adjacent cells yield ten quads. Toggle three zones, hide fill and preserve exterior halo through occluders. |
| 070 | E · FIN | Fish and glass | 3D, alpha | Animate two fish bodies and tails with independent phases. Draw room, zone and 40% tinted glass with depth writes. Compare distance sorting. |
| 071 | P · P3 | EDP Aquarium | 3D, port | Check three species in their fields, four lights, five panes, orbit and zones A/B/C. Compare halo through walls and fish, room, zones, frame, glass order. Record Q ambiguity. |

## 07 · Instances and growth

| Step | Role | Demonstration or milestone | Tags | Acceptance |
|---|---|---|---|---|
| 072 | D · INS1 | Instancing | 3D, performance | Scale from 2D offsets to thousands of 3D copies. Match seed and count against separate draws. Measure calls, CPU and frame time. |
| 073 | E · CUL | Group culling | 3D, performance | Observe rejected groups from another camera. Compare unculled image and count candidates and visible objects. |
| 074 | E · PHY | Phyllotaxis | 3D, procedural | Switch disc to cone, vary divergence and depth. Predict count before generation and cap growth while keeping UI responsive. |
| 075 | N · N3 | Romanesco and phyllotaxis | 3D, external | In a TS consumer vary one parameter at a time. Compare I=0, 90° and 137.5°. Record count, cap and time. Present as exploratory geometry. |
| 076 | E · EXP | Geometry expansion | 3D, shader | Replace seeds with instanced quads and houses. Separate expanded faces along normals and draw normal segments. |
| 077 | E · GRS | Grass | 3D, procedural | Vary density, wind and distance detail. Compare cutout and blending. |
| 078 | E · FUR | Fur shells | 3D, procedural | Vary layers along normals and noise threshold. Measure overdraw and inspect silhouette. |

## 08 · Surface deformation and water

| Step | Role | Demonstration or milestone | Tags | Acceptance |
|---|---|---|---|---|
| 079 | D · TEX4 | Tileable noise | preprocessing, texture | Vary demo seed, frequency and octaves. Overlay tile grid and inspect edges. |
| 080 | D · MAT6 | Vertex displacement | 3D, shader | Grow grid to 512×512. Deform positions, normals and wireframe. Compare profile with UV displacement. |
| 081 | E · LAB | Shader lab | shader, UI | Switch mesh, vertex and fragment code with typed controls and textures. Retain valid view on missing attribute. |
| 082 | D · GEO8 | Tangent frame | 3D, debug | Generate and show TBN. Test mirrored and degenerate UV, orientation and orthogonality under scaling. |
| 083 | D · MAT7 | Normal maps | 3D, lighting | Toggle flat and mapped normals on quad and OBJ under grazing light. Disable sRGB conversion for data. |
| 084 | E · PAR | Parallax | 3D, shader | Compare single step, layers and interpolated occlusion with adjustable scale. Contrast edges and silhouette with displaced geometry. |
| 085 | E · FOG | Fog | 3D, shader | Move between known markers and compare linear and exponential falloff. |
| 086 | D · SPR4 | Sun billboard | 3D, sky | Vary zenith and azimuth. Synchronize alpha disc, six-segment color interpolation and light direction. Compare fixed quad. |
| 087 | E · STR | Star trails | 3D, sky | Vary duration and rotation axis. Draw points and arc trails on the same sky. |
| 088 | E · WAV | Gerstner waves | 3D, shader | Sum three waves and derivatives in shader and CPU. Freeze time, mark samples and compare height and orientation without per-frame readback. |
| 089 | E · SEA | Ocean materials | 3D, shader | Combine two layers before lighting and one emissive layer afterward. Switch four presets, orbit and object camera. Resize panel. |
| 090 | P · P6 | Sea Animation | 3D, port | Compare grid, waves, wireframe, three layers, OBJ/MTL boat and maps, four presets, sun and cameras. Share clock. Document flotation corrections relative to original. |

## 09 · Compute and persistent state

| Step | Role | Demonstration or milestone | Tags | Acceptance |
|---|---|---|---|---|
| 091 | E · PIX | Pixel state | 2D, texture | Seed rectangular board with known pixels. Use nearest, repeat, pan and zoom. Ignore state alpha for display. |
| 092 | D · GPU1 | Compute ping-pong | compute, GPU | Shift a toroidal mask with dimensions unevenly divisible by workgroup size. Compare several steps with CPU and consume on GPU. |
| 093 | D · GPU2 | History colors | compute, 2D | Toggle binary and persistence. Verify white, gray, red and dark red sequence for prescribed states. Separate world and viewport sizes. |
| 094 | P · P5 | Conway GPU | compute, port | Fix world at startup. Test centered seed, block, oscillator and glider crossing edges. Include trails from first version. Compare IPS, FPS and pan/zoom. Keep headless benchmark external. |
| 095 | D · GPU3 | Particle update | compute, 3D | Switch CPU/GPU with identical seed. Render oriented quads with lifetime and color without per-frame readback. |
| 096 | E · IMP | Sphere impostors | compute, 3D | Clip discs, toggle simple and Phong shading. Overlap two spheres, vary size and check fall and bounce at 60 steps/s. |
| 097 | D · GPU4 | Spatial hashes | compute, GPU | Color cells, sort key-index pairs on GPU and find ranges. Compare neighbors with CPU for empty cells, duplicates and boundaries. Algorithm stays in demo. |
| 098 | E · COL | Particle contacts | compute, 3D | Compare few spheres with all-pairs. Adjust spring, friction and attraction. Test 128³ grid and measure memory before scaling population. |
| 099 | E · VOX | Point clouds | preprocessing, 3D | Load precomputed XYZ, add another cloud and drag sphere in camera plane. Mesh surface or volume sampling is optional for P7. |
| 100 | P · P7 | Particle System | compute, port | Verify physics, UI, orbit and shading. Measure 262,144 and explore 524,288 if feasible without FPS guarantees. Complete parity includes seven loads, four insertions and collider. |
| 101 | E · MC | Marching cubes | preprocessing, volume | Extract on CPU. Move threshold and inspect cracks and normals. Compare Aquarium cell faces before considering compute. |

## 10 · Passes and image effects

| Step | Role | Demonstration or milestone | Tags | Acceptance |
|---|---|---|---|---|
| 102 | D · PAS1 | Render targets | passes, 3D | Compare direct and identity texture output. Switch to rear camera, transform quad and toggle per-view edges. Recreate targets on resize. |
| 103 | D · DBG6 | Depth inspector | debug, passes | Switch raw, linearized and color views in inset or fullscreen. Vary near/far. Sample in later pass without continuous CPU copies. |
| 104 | H · HST7 | Frame capture | debug, integration | Fix camera, clock and seed. Save before UI and with overlays. Compare regions with tolerances and record adapter. |
| 105 | E · PXL | Pixelation | postprocessing, 2D | Adjust pixel block size. Switch object material and full screen. |
| 106 | E · EDG | Edge filters | postprocessing, 3D | Compare on adjacent same-color models. Produce normals in auxiliary pass. Vary thickness and threshold. |
| 107 | D · PAS2 | MSAA resolve | passes, AA | Compare off and 4× where supported. Resolve before grayscale and resize. |
| 108 | E · FXA | FXAA | postprocessing, AA | Replay same trajectory with AA off, FXAA and MSAA. Inspect text drawn outside pass. |
| 109 | E · DOF | Depth of field | postprocessing, 3D | Shift focus from foreground to background. Detect edge halos. |
| 110 | D · ENV3 | Static environment capture | preprocessing, sky | Choose resolution, omit reflector and capture at startup. Move object and verify frozen reflection. |
| 111 | E · DYN | Dynamic reflections | passes, sky | Refresh every N frames or seconds. Compare lag and cost against fixed capture. |
| 112 | E · RIP | Shore ripples | 3D, shader | Intersect surface with slope. Adjust band width and speed while excluding water from opaque depth. |
| 113 | E · FOA | Sea foam | 3D, shader | Inspect crests and shoreline independently. Vary intensity and scale. Independent extension beyond P6. |

## 11 · Shadows and HDR

| Step | Role | Demonstration or milestone | Tags | Acceptance |
|---|---|---|---|---|
| 114 | D · PAS3 | Shadow map | passes, shadows | Switch orthographic directional, spot and limited point projection. Compare hard shadows, bias and 3×3 PCF. Clip outside map and display it. |
| 115 | D · PAS4 | Cascades | passes, shadows | Try three and five cascades within budget. Limit window to 1920×1080. Use C to freeze and show translucent volumes. Select layer and inspect map, colors and transitions. |
| 116 | D · PAS5 | HDR | passes, HDR | Compare saturation, vary exposure and intensity above one and convert color once. Query formats. |
| 117 | D · PAS6 | Gaussian bloom | postprocessing, HDR | Separate scene and brightness. Inspect threshold and horizontal and vertical Gaussian passes on two targets. Add before tone mapping. |
| 118 | E · BLM | Multilevel bloom | postprocessing, HDR | Compare previous filter and thresholded six-level chain. Adjust radius and mix at fixed exposure. |
| 119 | E · JRN | Journey composition | debug, HDR | After sky draw depth-tested aids, opaque objects, then distance-sorted sprites with writes enabled. Inspect brightness alpha before bloom. |
| 120 | P · P8 | Journey Engine subset | 3D, port | Only frozen camera, grid, axes, frustum and post-opaque sprite queue by squared distance with ks.x tie break, no discard and depth writes. Exclude CatchGame. |
| 121 | E · PNT | Point shadows | passes, shadows | Move a light inside a room. Compare one projection and six faces with soft filtering at seams. |

## 12 · Advanced lighting and animation

| Step | Role | Demonstration or milestone | Tags | Acceptance |
|---|---|---|---|---|
| 122 | D · PAS7 | Deferred lighting | passes, lighting | Inspect position, normal and albedo with specular. Compare 32 lights with and without radius. Reuse depth for markers and defer transparency. |
| 123 | E · AO | SSAO | postprocessing, lighting | Show occlusion before and after filtering. Vary sample count, radius and bias. Apply only to ambient light. |
| 124 | D · MAT8 | PBR | 3D, PBR | Compare roughness and metallic grid with five-map materials. Inspect GGX, Smith and Fresnel under four lights. |
| 125 | D · ENV4 | Diffuse IBL | preprocessing, PBR | Rotate environment. Toggle background alone and precomputed diffuse ambient. Verify orientation of six faces. |
| 126 | D · ENV5 | Specular IBL | preprocessing, PBR | Show mip by roughness and integration table. Compare scalar and textured materials without seams. |
| 127 | H · ANI1 | Skinning | preprocessing, animation | Load rigged asset such as converted glTF. Inspect hierarchy, inverse bind matrices and four normalized weights. Avoid requiring FBX on web. |
| 128 | D · ANI2 | Clip blending | 3D, animation | Advance and blend clips via CPU TRS and slerp. Visualize bones. Check position, lit normals and independent materials on two models. |
