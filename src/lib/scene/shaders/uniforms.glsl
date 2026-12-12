uniform vec2 uResolution;
uniform float uDpr;
uniform float uUnit;
uniform float uAspect;
uniform vec4 uNoiseOffset;

uniform vec3 uPaper;
uniform vec4 uPaperTooth;
uniform vec4 uPaperLight;

uniform vec3 uPigmentDeep;
uniform vec3 uPigmentLight;
uniform vec3 uPigmentWarm;

uniform vec4 uStoneFrame;
uniform vec4 uStoneTone;
uniform vec4 uStoneBounds;
uniform vec2 uStoneOutline[STONE_POINTS];
uniform vec4 uStonePlanes[STONE_PLANES];
uniform vec4 uStonePlaneStyle[STONE_PLANES];

uniform vec4 uPuddleBounds;
uniform vec4 uPuddleLobes[PUDDLE_LOBES];
uniform vec4 uPuddleIslets[PUDDLE_ISLETS];
uniform vec4 uPuddleTone;
uniform vec4 uPuddleEdge;

uniform vec4 uSkyMasses[SKY_MASSES];
uniform vec4 uSky;
uniform vec2 uSkyOffset;
uniform vec4 uReflection;

uniform vec4 uReserves[RESERVES];
uniform int uReserveCount;

uniform vec4 uDropAt[DROPS];
uniform vec4 uDropShape[DROPS];
uniform int uDropCount;
