# Capability and consumer index

Generated from [plan.json](plan.json). See [roles and evidence](README.md) and [acceptance](roadmap.md). Uses are derived from direct requirements.

| Code | Role | Capability or purpose | Step and first exercise | Requires | Used by | Prior milestone checks | Origins |
|---|---|---|---|---|---|---|---|
| HST1 | H | Presentation and surface lifecycle | 001 Surface lifecycle | — | 002, 010 | — | — |
| GEO1 | D | Non-indexed drawing and interpolated attributes | 002 RGB triangle | HST1 | 003 | — | G1 |
| GEO2 | D | Indexed meshes and basic validation | 003 Indexed quad | GEO1 | 004, 005, 006, 008, 014, 034, 039, 057, 068 | — | G2, G4, C1 |
| DBG1 | D | Line primitives and triangle edges | 004 Triangle edges | GEO2 | 009, 012, 028, 056, 082 | — | G2, G4, C1 |
| HST2 | H | Native Rust, Rust/Wasm and JS/TS package consumption | 005 Isolated consumers | GEO2 | 012, 026, 027, 042, 044, 074 | — | — |
| SCN1 | D | Local transforms and matrix composition | 006 Pivot | GEO2 | 007, 009, 011, 028 | — | G3, C2 |
| SCN2 | D | Shared resources and per-draw parameters | 007 Four clocks | SCN1 | 012, 013, 015, 016, 034, 072 | — | G5, C2 |
| GEO3 | D | Triangle, rectangle, circle and ring generators | 008 Planar primitives | GEO2 | 017, 023, 029 | — | A2 |
| DBG2 | D | Configurable axes and grid | 009 Local and world axes | SCN1, DBG1 | 034, 062, 063 | — | P8 |
| HST3 | H | Events, focus and CSS-to-pixel conversion | 010 Input recovery | HST1 | 011, 012, 013, 018, 025, 031, 035 | — | G6 |
| CAM1 | D | 2D camera, inverse projection and logical framing | 011 Orthographic view | SCN1, HST3 | 022, 023, 030, 033, 040, 091, 093 | — | P1, P5 |
| UI1 | H | Bounded egui controls from Rust and TS | 012 Minimal inspector | HST2, HST3, SCN2, DBG1 | 020, 037, 048, 074, 081, 089, 098, 099 | — | G10 |
| HST4 | H | Delta time, pause, fixed steps and metrics | 013 Independent clocks | SCN2, HST3 | 019, 021, 026, 033, 056, 063, 077, 088, 090, 092, 094, 104, 111 | — | P1, P5 |
| TEX1 | D | Asynchronous texture loading, UV and sampling | 014 Texture sampling | GEO2 | 015, 018, 036, 046, 047, 059, 079 | — | G7, C3 |
| TEX2 | D | Alpha blending and stable ordering without depth | 015 Sprites and alpha | TEX1, SCN2 | 021, 023, 029, 031, 040, 053, 064, 086, 095 | — | G8, L6 |
| SCN3 | D | Hierarchy and group reuse | 016 Scene tree | SCN2 | 017, 022, 029, 038, 052, 053, 055, 058, 062, 070, 127 | — | G13 |
| ORB | E | Orbital composition | 017 Moon orbit | SCN3, GEO3 | — | — | X1 |
| MAT1 | D | Multiple texture-sampler pairs and per-frame parameters | 018 Two samplers | TEX1, HST3 | 019, 020, 024, 084, 089 | — | G12, C4 |
| UV | E | Noise-dependent texture lookup | 019 Water on a quad | MAT1, HST4 | — | — | A1 |
| MAT2 | D | Editable WGSL material and diagnostics | 020 Fragment lab | MAT1, UI1 | 080, 081, 085, 102, 105 | — | — |
| SPR1 | D | UV regions and frame animation | 021 Atlas playback | TEX2, HST4 | 022, 030, 033 | — | — |
| SPR2 | D | Moving layers and screen-space elements | 022 Scrolling layers | SPR1, SCN3, CAM1 | 024, 026, 027 | — | P1 |
| DBG3 | D | Display of application-supplied 2D colliders | 023 Collision circles | GEO3, CAM1, TEX2 | 026, 029 | — | P1, A2 |
| MAT3 | D | Shared parameter per draw group | 024 Grayscale transition | SPR2, MAT1 | 026 | — | P1 |
| HST5 | H | Touch controls and cancellation | 025 Concurrent touches | HST3 | — | — | X22 |
| P1 | P | External consumer | 026 Space War | HST2, HST4, SPR2, DBG3, MAT3 | — | 013, 015, 016, 021, 022, 023, 024 | P1 |
| HST6 | H | Resource disposal and recreation | 027 Mount lifecycle | HST2, SPR2 | 032 | — | — |
| GEO4 | D | Polylines, markers and resampling | 028 Editable curves | DBG1, SCN1 | 029, 051, 076, 087 | — | G14, A2 |
| SIL | E | Silhouette triangulation | 029 Vehicle silhouette | GEO4, SCN3, GEO3, DBG3, TEX2 | — | — | A2 |
| TXT1 | D | In-scene atlas text and glyph metrics | 030 Text atlas | SPR1, CAM1 | — | — | G9, L25, P4 |
| UI2 | H | Panel integration with sprites and state | 031 Interactive cards | TEX2, HST3 | 032 | — | P4 |
| UI3 | H | Focus, navigation and host lifecycle | 032 Application flow | UI2, HST6 | 033 | — | P4 |
| P4 | P | External consumer | 033 Final Reality | UI3, SPR1, CAM1, HST4 | — | 015, 027, 031, 032 | P4 |
| DEP1 | D | Depth test, depth writes and clearing | 034 Depth and culling | GEO2, SCN2, DBG2 | 035, 064, 066, 102 | — | G16, L4 |
| CAM2 | D | Perspective, orthographic, asymmetric frustum and orbit | 035 Orbit projection | DEP1, HST3 | 036, 037, 039, 040, 043, 044, 045, 051, 054, 058, 064, 071, 072, 075, 085, 086, 095, 100, 103 | — | G17, G14 |
| GEO5 | D | UV seams and per-corner attributes | 036 Atlas cube | CAM2, TEX1 | 038, 049, 054 | — | G18, C5 |
| CAM3 | H | First-person control and camera switching | 037 Free camera | CAM2, UI1 | 038, 050, 055, 061, 063, 089 | — | C6 |
| HIE | E | 3D hierarchies | 038 Vehicle hierarchy | SCN3, GEO5, CAM3 | — | — | G21, C6 |
| GEO6 | D | Sphere, cube, capped cylinder, cone and capsule | 039 Rotational solids | CAM2, GEO2 | 041 | — | X2 |
| SPR3 | D | 3D followed by 2D composition | 040 3D plus HUD | CAM2, TEX2, CAM1 | 055, 102 | — | G19 |
| LIT1 | D | Face and vertex normals, normal matrix and point lighting | 041 Lighting and normals | GEO6 | 042, 047, 057, 058, 065, 075, 078, 082, 106 | — | G22, C7 |
| GEO7 | D | Partial updates and topology replacement | 042 Dynamic mesh | LIT1, HST2 | 043, 045, 080, 101 | — | — |
| TUB | E | Swept surface and longitudinal seam | 043 Parametric tube | GEO7, CAM2 | 044 | — | N2 |
| N2 | N | External consumer | 044 Raup shells | TUB, CAM2, HST2 | — | 005, 035, 041, 042, 043 | N2 |
| CAM4 | D | Screen ray construction and unprojection | 045 Ray picking | CAM2, GEO7 | 099 | — | N2 |
| TEX3 | D | Mip generation and selection | 046 Mip levels | TEX1 | 049, 118, 126 | — | G11, C3 |
| MAT4 | D | sRGB decoding and final color conversion | 047 Color transfer | LIT1, TEX1 | 048, 116 | — | L13 |
| LIT2 | D | Material coefficients and Phong versus Blinn–Phong | 048 Phong and Blinn | MAT4, UI1 | 049, 050, 067, 096 | — | C8, L1, L12 |
| LIT3 | D | Diffuse and specular material maps | 049 Lighting maps | LIT2, TEX3, GEO5 | 052, 053, 060, 083, 128 | — | G23, L2, P2 |
| LIT4 | D | Directional, point and spot lights with attenuation | 050 Light types | LIT2, CAM3 | 060, 086, 088, 114 | — | C10, L3 |
| SPL | E | Nonuniform splines and local frames | 051 Closed Hermite track | GEO4, CAM2 | 052 | — | X13, P2 |
| RIB | E | Track sweep and submeshes | 052 Banked ribbon | SPL, LIT3, SCN3 | 055 | — | P2 |
| MAT5 | D | Index ranges with independent materials and state | 053 Body panels | LIT3, SCN3, TEX2 | 056, 059, 066 | — | P2 |
| ENV1 | D | Centered sky with six images or a 4×3 atlas | 054 Sky layouts | GEO5, CAM2 | 056, 061, 065 | — | A4, P2 |
| MAP | E | Multiple representations of the same curve | 055 Minimap | RIB, CAM3, SPR3, SCN3 | 056 | — | P2 |
| P2 | P | External consumer | 056 Crazy Racer | ENV1, MAT5, MAP, HST4, DBG1 | — | 040, 049, 051, 052, 053, 054, 055 | P2 |
| IO1 | H | OFF conversion to meshes and normals | 057 OFF solids | GEO2, LIT1 | 058, 061 | — | A3, A4 |
| TMP | E | Baseline reference scene | 058 Temple | IO1, SCN3, CAM2, LIT1 | 061 | — | A3 |
| IO2 | H | OBJ, MTL, groups, textures and path resolution | 059 OBJ and MTL | MAT5, TEX1 | 070, 076, 082, 127 | — | G24, C9, P3, P6 |
| LIT5 | D | Accumulation of multiple lights and markers | 060 Ten lights | LIT3, LIT4 | 061, 070, 116, 122 | — | C12, A4, P3 |
| AIR | E | Extension of the baseline scene | 061 Aircraft | TMP, IO1, ENV1, CAM3, LIT5 | 062 | — | A4 |
| DBG4 | D | Independent world boxes and mesh bounds | 062 Contact and jump | AIR, DBG2, SCN3 | 096, 098 | — | A5 |
| DBG5 | D | Frozen view, frustum and depth-tested diagnostics | 063 Frustum inspection | CAM3, DBG2, HST4 | 073, 115, 119 | — | P8 |
| DEP2 | D | Explicit or distance ordering and configurable depth writes | 064 Transparency order | DEP1, TEX2, CAM2 | 069, 070, 077, 078, 119 | — | P8, L6, P3 |
| ENV2 | D | Cubemap, skybox and static reflection | 065 Static cubemap | ENV1, LIT1 | 070, 110 | — | C13, L8, P3 |
| DEP3 | D | Stencil mask and enlarged silhouette | 066 Selection outline | DEP1, MAT5 | 067, 069 | — | L5, X3, P3 |
| CEL | E | Lighting bands | 067 Cel shading | DEP3, LIT2 | — | — | X4 |
| VOL1 | H | 3D scalar field loading | 068 Volume data | GEO2 | 069, 101 | — | — |
| ISO | E | Boundary geometry and mask | 069 Exposed faces | VOL1, DEP2, DEP3 | 071 | — | P3 |
| FIN | E | Articulation and fixed draw order | 070 Fish and glass | IO2, SCN3, ENV2, DEP2, LIT5 | 071 | — | P3 |
| P3 | P | External consumer | 071 EDP Aquarium | ISO, FIN, CAM2 | — | 059, 060, 064, 065, 066, 068, 069, 070 | P3 |
| INS1 | D | Per-instance attributes and matrices | 072 Instancing | SCN2, CAM2 | 073, 074, 076, 077, 078, 095 | — | L10 |
| CUL | E | Frustum culling | 073 Group culling | INS1, DBG5 | — | — | N3 |
| PHY | E | Parametric instance updates | 074 Phyllotaxis | INS1, UI1, HST2 | 075 | — | N3 |
| N3 | N | External consumer | 075 Romanesco and phyllotaxis | PHY, LIT1, CAM2 | — | 005, 041, 072, 074 | N3 |
| EXP | E | Alternatives to geometry shaders | 076 Geometry expansion | INS1, GEO4, IO2 | — | — | G15, L9 |
| GRS | E | Alpha-tested instances | 077 Grass | INS1, DEP2, HST4 | — | — | X7 |
| FUR | E | Displaced layers | 078 Fur shells | INS1, LIT1, DEP2 | — | — | X8 |
| TEX4 | D | Texture data upload and updates | 079 Tileable noise | TEX1 | 081, 088, 091, 092, 113, 123 | — | X11 |
| MAT6 | D | Programmable vertex shader and 32-bit indices | 080 Vertex displacement | GEO7, MAT2 | 081, 088, 112, 113 | — | X14, P6 |
| LAB | E | Combining shader stages and resources | 081 Shader lab | MAT6, MAT2, TEX4, UI1 | — | — | — |
| GEO8 | D | Tangent, bitangent and normal | 082 Tangent frame | IO2, LIT1, DBG1 | 083 | — | L16, P6 |
| MAT7 | D | Tangent-space normal mapping | 083 Normal maps | GEO8, LIT3 | 084, 089, 124 | — | L16, P6 |
| PAR | E | Parallax mapping | 084 Parallax | MAT7, MAT1 | — | — | L17 |
| FOG | E | Distance attenuation | 085 Fog | CAM2, MAT2 | — | — | X20 |
| SPR4 | D | Billboards and direction-dependent background | 086 Sun billboard | CAM2, TEX2, LIT4 | 087, 090 | — | X18 |
| STR | E | Stars and trails | 087 Star trails | SPR4, GEO4 | — | — | X19 |
| WAV | E | Agreement between surface and support point | 088 Gerstner waves | MAT6, TEX4, LIT4, HST4 | 089 | — | P6 |
| SEA | E | Material composition and attached camera | 089 Ocean materials | WAV, MAT7, MAT1, UI1, CAM3 | 090 | — | P6 |
| P6 | P | External consumer | 090 Sea Animation | SEA, SPR4, HST4 | — | 012, 046, 059, 079, 080, 082, 083, 086, 088, 089 | P6 |
| PIX | E | Discrete texture inspection | 091 Pixel state | TEX4, CAM1 | 094 | — | P5 |
| GPU1 | D | Compute dispatch and double buffering | 092 Compute ping-pong | TEX4, HST4 | 093, 095, 097 | — | P5 |
| GPU2 | D | Temporal history and display without CPU readback | 093 History colors | GPU1, CAM1 | 094 | — | P5 |
| P5 | P | External consumer | 094 Conway GPU | GPU2, PIX, HST4 | — | 011, 013, 091, 092, 093 | P5 |
| GPU3 | D | Simulation buffer as instance data | 095 Particle update | GPU1, INS1, CAM2, TEX2 | 096, 099 | — | X21, P7 |
| IMP | E | Impostors with depth and motion integration | 096 Sphere impostors | GPU3, LIT2, DBG4 | 098 | — | P7 |
| GPU4 | D | Dispatch chain with intermediate storage | 097 Spatial hashes | GPU1 | 098 | — | P7 |
| COL | E | Neighbor-based integration and contact | 098 Particle contacts | GPU4, IMP, DBG4, UI1 | 100 | — | P7 |
| VOX | E | Loading, resetting and inserting positions | 099 Point clouds | GPU3, CAM4, UI1 | — | — | P7 |
| P7 | P | External consumer | 100 Particle System | COL, CAM2 | — | 012, 072, 092, 095, 096, 097, 098 | P7 |
| MC | E | Isosurface extraction | 101 Marching cubes | VOL1, GEO7 | — | — | X12 |
| PAS1 | D | Offscreen color and depth targets | 102 Render targets | DEP1, SPR3, MAT2 | 103, 104, 105, 106, 107, 108, 109, 110, 116 | — | G20, L7 |
| DBG6 | D | Attachment inspection and depth conversion | 103 Depth inspector | PAS1, CAM2 | 106, 109, 112, 113, 114, 117, 123 | — | L4 |
| HST7 | H | Explicit readback and visual regression | 104 Frame capture | PAS1, HST4 | — | — | G20 |
| PXL | E | Local and global pixelation | 105 Pixelation | PAS1, MAT2 | — | — | X17 |
| EDG | E | Color, depth or normal edge detection | 106 Edge filters | PAS1, DBG6, LIT1 | — | — | X5 |
| PAS2 | D | MSAA and texture resolve | 107 MSAA resolve | PAS1 | 108 | — | L11 |
| FXA | E | Edge filtering | 108 FXAA | PAS1, PAS2 | — | — | X16 |
| DOF | E | Depth-based blur | 109 Depth of field | DBG6, PAS1 | — | — | X15 |
| ENV3 | D | Six-face cubemap capture | 110 Static environment capture | ENV2, PAS1 | 111, 121, 125 | — | X6 |
| DYN | E | Periodic recapture | 111 Dynamic reflections | ENV3, HST4 | — | — | X6 |
| RIP | E | Intersection by depth difference | 112 Shore ripples | DBG6, MAT6 | — | — | X9 |
| FOA | E | Mask blending | 113 Sea foam | DBG6, MAT6, TEX4 | — | — | X10 |
| PAS3 | D | Light-space depth and filtered comparison | 114 Shadow map | DBG6, LIT4 | 115, 121 | — | C11, L14 |
| PAS4 | D | Depth layers fitted to subfrusta | 115 Cascades | PAS3, DBG5 | — | — | C17, L14 |
| PAS5 | D | Floating-point target and tone mapping | 116 HDR | PAS1, MAT4, LIT5 | 117, 124 | — | C14, L18 |
| PAS6 | D | Multiple outputs and ping-pong blur | 117 Gaussian bloom | PAS5, DBG6 | 118, 119, 122 | — | C15, L19 |
| BLM | E | Downsampling and reconstruction pyramid | 118 Multilevel bloom | PAS6, TEX3 | — | — | C16 |
| JRN | E | Inspection and transparency composition in HDR | 119 Journey composition | PAS6, DBG5, DEP2 | 120 | — | P8 |
| P8 | P | External consumer | 120 Journey Engine subset | JRN | — | 063, 064, 116, 117, 119 | P8 |
| PNT | E | Six radial depth views | 121 Point shadows | PAS3, ENV3 | — | — | L15 |
| PAS7 | D | G-buffer, shared depth and forward composition | 122 Deferred lighting | PAS6, LIT5 | 123 | — | L20 |
| AO | E | View-space SSAO | 123 SSAO | PAS7, TEX4, DBG6 | — | — | L21 |
| MAT8 | D | Microfacet BRDF and PBR maps | 124 PBR | PAS5, MAT7 | 125 | — | L22 |
| ENV4 | D | HDR panorama conversion to cubemap and convolution | 125 Diffuse IBL | ENV3, MAT8 | 126 | — | L23 |
| ENV5 | D | Prefiltered environment and BRDF lookup table | 126 Specular IBL | ENV4, TEX3 | — | — | L24 |
| ANI1 | H | Hierarchy, weights and clip import | 127 Skinning | SCN3, IO2 | 128 | — | C18 |
| ANI2 | D | Bone palette skinning | 128 Clip blending | ANI1, LIT3 | — | — | C18 |

## Historical reference index

| Origin | Related steps |
|---|---|
| G1 | 002 |
| G2 | 003, 004 |
| G3 | 006 |
| G4 | 003, 004 |
| G5 | 007 |
| G6 | 010 |
| G7 | 014 |
| G8 | 015 |
| G9 | 030 |
| G10 | 012 |
| G11 | 046 |
| G12 | 018 |
| G13 | 016 |
| G14 | 028, 035 |
| G15 | 076 |
| G16 | 034 |
| G17 | 035 |
| G18 | 036 |
| G19 | 040 |
| G20 | 102, 104 |
| G21 | 038 |
| G22 | 041 |
| G23 | 049 |
| G24 | 059 |
| C1 | 003, 004 |
| C2 | 006, 007 |
| C3 | 014, 046 |
| C4 | 018 |
| C5 | 036 |
| C6 | 037, 038 |
| C7 | 041 |
| C8 | 048 |
| C9 | 059 |
| C10 | 050 |
| C11 | 114 |
| C12 | 060 |
| C13 | 065 |
| C14 | 116 |
| C15 | 117 |
| C16 | 118 |
| C17 | 115 |
| C18 | 127, 128 |
| L1 | 048 |
| L2 | 049 |
| L3 | 050 |
| L4 | 034, 103 |
| L5 | 066 |
| L6 | 015, 064 |
| L7 | 102 |
| L8 | 065 |
| L9 | 076 |
| L10 | 072 |
| L11 | 107 |
| L12 | 048 |
| L13 | 047 |
| L14 | 114, 115 |
| L15 | 121 |
| L16 | 082, 083 |
| L17 | 084 |
| L18 | 116 |
| L19 | 117 |
| L20 | 122 |
| L21 | 123 |
| L22 | 124 |
| L23 | 125 |
| L24 | 126 |
| L25 | 030 |
| A1 | 019 |
| A2 | 008, 023, 028, 029 |
| A3 | 057, 058 |
| A4 | 054, 057, 060, 061 |
| A5 | 062 |
| X1 | 017 |
| X2 | 039 |
| X3 | 066 |
| X4 | 067 |
| X5 | 106 |
| X6 | 110, 111 |
| X7 | 077 |
| X8 | 078 |
| X9 | 112 |
| X10 | 113 |
| X11 | 079 |
| X12 | 101 |
| X13 | 051 |
| X14 | 080 |
| X15 | 109 |
| X16 | 108 |
| X17 | 105 |
| X18 | 086 |
| X19 | 087 |
| X20 | 085 |
| X21 | 095 |
| X22 | 025 |
| P1 | 011, 013, 022, 023, 024, 026 |
| P2 | 049, 051, 052, 053, 054, 055, 056 |
| P3 | 059, 060, 064, 065, 066, 069, 070, 071 |
| P4 | 030, 031, 032, 033 |
| P5 | 011, 013, 091, 092, 093, 094 |
| P6 | 059, 080, 082, 083, 088, 089, 090 |
| P7 | 095, 096, 097, 098, 099, 100 |
| P8 | 009, 063, 064, 119, 120 |
| N2 | 043, 044, 045 |
| N3 | 073, 074, 075 |

## Earlier 96-step plan

| Origin | Related steps |
|---|---|
| 01 | 001 |
| 02 | 002 |
| 03 | 003, 004 |
| 04 | 006, 009 |
| 05 | 007, 008 |
| 06 | 010, 011 |
| 07 | 012 |
| 08 | 014 |
| 09 | 015 |
| 10 | 018 |
| 11 | 019 |
| 12 | 020 |
| 13 | 021 |
| 14 | 022, 023 |
| 15 | 025 |
| 16 | 026 |
| 17 | 016 |
| 18 | 017 |
| 19 | 028 |
| 20 | 029 |
| 21 | 030 |
| 22 | 031 |
| 23 | 033 |
| 24 | 034 |
| 25 | 035 |
| 26 | 036 |
| 27 | 037, 038 |
| 28 | 039 |
| 29 | 040 |
| 30 | 041 |
| 31 | 042 |
| 32 | 044 |
| 33 | 047 |
| 34 | 048 |
| 35 | 049 |
| 36 | 046 |
| 37 | 050 |
| 38 | 058 |
| 39 | 059 |
| 40 | 060 |
| 41 | 065 |
| 42 | 061 |
| 43 | 062 |
| 44 | 051 |
| 45 | 052 |
| 46 | 056 |
| 47 | 063, 120 |
| 48 | 064, 120 |
| 49 | 066 |
| 50 | 067 |
| 51 | 072 |
| 52 | 075 |
| 53 | 068 |
| 54 | 071 |
| 55 | 079 |
| 56 | 080 |
| 57 | 081 |
| 58 | 085 |
| 59 | 086 |
| 60 | 087 |
| 61 | 090 |
| 62 | 076 |
| 63 | 077 |
| 64 | 078 |
| 65 | 102 |
| 66 | 105 |
| 67 | 106 |
| 68 | 107 |
| 69 | 108 |
| 70 | 109 |
| 71 | 110 |
| 72 | 111 |
| 73 | 112 |
| 74 | 113 |
| 75 | 091 |
| 76 | 092 |
| 77 | 094 |
| 78 | 095 |
| 79 | 096 |
| 80 | 099 |
| 81 | 100 |
| 82 | 101 |
| 83 | 114 |
| 84 | 121 |
| 85 | 115 |
| 86 | 083 |
| 87 | 084 |
| 88 | 116 |
| 89 | 117 |
| 90 | 118 |
| 91 | 122 |
| 92 | 123 |
| 93 | 124 |
| 94 | 125 |
| 95 | 126 |
| 96 | 128 |
