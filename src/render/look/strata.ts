import { type MeshStandardMaterial, RepeatWrapping } from "three";
import { random } from "../../sim/boxes";
import { canvas, texture } from "./foundry";

// A tile of split limestone. The joins, wet streaks and chips share mip levels
// so the thin details disappear together as the chase camera pulls away.
function limestone() {
  const g = canvas(1024, 1024, "#677278");
  const rand = random(914);
  const rows = [0, 68, 227, 262, 407, 515, 716, 768, 955, 1024];
  for (let j = 1; j < rows.length; j++) {
    const y = rows[j - 1],
      h = rows[j] - y;
    const shade = g.createLinearGradient(0, y, 0, y + h);
    shade.addColorStop(0, "#283a42");
    shade.addColorStop(0.06, "#65747a");
    shade.addColorStop(0.42, j % 3 === 0 ? "#95aba8" : "#bac3b9");
    shade.addColorStop(0.94, "#d4d6c6");
    shade.addColorStop(1, "#eef1d9");
    g.fillStyle = shade;
    g.fillRect(0, y, 1024, h);
    for (let i = 0; i < 38; i++) {
      const x = rand() * 1024,
        w = 1 + rand() ** 3 * 38;
      const run = g.createLinearGradient(0, y, 0, y + h);
      run.addColorStop(0, i % 3 ? "#14383a8c" : "#4238207d");
      run.addColorStop(1, "#15302700");
      g.fillStyle = run;
      g.fillRect(x, y, w, h);
    }
    for (let i = 0; i < 6; i++) {
      let x = ((i + rand()) * 1024) / 6;
      const split = new Path2D();
      split.moveTo(x, y);
      const lean = rand() * 0.5 - 0.25;
      for (let k = 1; k <= 8; k++) {
        x += (lean * h) / 8 + rand() * 22 - 11;
        split.lineTo(x, y + (k * h) / 8);
      }
      g.strokeStyle = "#f3e8cc9c";
      g.lineWidth = 6;
      g.stroke(split);
      g.translate(2, 0);
      g.strokeStyle = "#1d2b31ec";
      g.lineWidth = 4;
      g.stroke(split);
      g.translate(-2, 0);
    }
  }
  for (let i = 0; i < 18000; i++) {
    const x = rand() * 1024,
      y = rand() * 1024;
    g.fillStyle = i % 2 ? "#1c373747" : "#fff7dd73";
    g.fillRect(x, y, rand() ** 4 * 24 + 1, rand() * 3 + 1);
  }
  const map = texture(g);
  map.wrapS = map.wrapT = RepeatWrapping;
  return map;
}

// Low retaining courses and the ruts of the salt carts are flush with the turf.
// Ragged ends of the flags disappear under the grass, leaving a broken verge.
function cartway() {
  const g = canvas(768, 768, "#434842");
  const rand = random(538);
  for (let i = 0; i < 24; i++) {
    const y = i * 32;
    const seam = 325 + rand() * 133;
    const left = 177 + rand() * 86,
      right = 768 - 177 - rand() * 64;
    for (const [a, b] of [
      [left, seam],
      [seam, right],
    ]) {
      const offset = rand() * 22 - 11;
      g.fillStyle = ["#8e9186", "#696e67", "#818578", "#a2a192"][i % 4];
      g.beginPath();
      g.moveTo(a + 3, y);
      g.lineTo(b - 2, y);
      g.lineTo(b + offset - 3, y + 22);
      g.lineTo(b + offset - 12, y + 30);
      g.lineTo(a + offset, y + 30);
      g.fill();
      g.fillStyle = "#c1bba4";
      g.fillRect(a + 6, y, b - a - 12, 2);
    }
    for (const x of [278, 480]) {
      g.fillStyle = "#49402c9c";
      g.fillRect(x, y, 10, 32);
      g.fillStyle = "#d2bd86ac";
      g.fillRect(x + 8, y, 4, 32);
    }
  }
  for (let i = 0; i < 8500; i++) {
    const x = rand() * 768,
      y = rand() * 768;
    g.fillStyle = i % 2 ? "#ede5c352" : "#2f352b61";
    g.fillRect(x, y, rand() ** 3 * 12 + 1, rand() * 6 + 1);
  }
  const map = texture(g);
  map.wrapT = RepeatWrapping;
  return map;
}

export function strata(mist: MeshStandardMaterial) {
  const m = mist.clone();
  const rock = limestone(),
    lane = cartway();
  m.onBeforeCompile = (shader, renderer) => {
    mist.onBeforeCompile(shader, renderer);
    shader.uniforms.lane = { value: lane };
    shader.uniforms.limestone = { value: rock };
    shader.vertexShader =
      "attribute vec4 bed; varying vec4 stoneAt; varying float soaked;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
    stoneAt=bed;
    // The three spillways wash the front face of each flank.
    float x=abs(bed.x);
    float gap=min(min(abs(x-64.)-10.5,abs(x-44.)-6.),abs(x-19.)-5.);
    soaked=max(0.,-bed.w)*smoothstep(11.,18.,bed.z)*(1.-smoothstep(.0,5.,gap));`,
      );
    shader.fragmentShader =
      "uniform sampler2D limestone,lane; varying vec4 stoneAt; varying float soaked;\n" +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
      // In each box's own frame, y=0 is the turf line. Project across the
      // dominant plane so a sheer face has as much detail as the path above.
      vec3 p=stoneAt.xyz;
      vec3 n=abs(cross(dFdx(p),dFdy(p)));
      vec2 uv=n.y>max(n.x,n.z)?p.xz:vec2(n.x>n.z?p.z:p.x,p.y);
      vec3 grain=texture2D(map,uv/17.).rgb;
      float fleck=texture2D(map,uv*.42).r;
      float fault=.23*sin(uv.x*.58)+.49*sin(uv.x*.27+uv.y*.19);
      float drift=fault+.42*(grain.r-.8)+.12*(fleck-.8);
      vec3 bedrock=texture2D(limestone,(uv+vec2(.34*grain.b,drift))/15.).rgb;
      float peat=smoothstep(-1.7,-.15,p.y+drift+1.3*(grain.g-.72));
      float wash=.5+.24*sin(.42*p.x+.36*p.z+3.*grain.b)+.26*sin(p.x*.62-.23*p.z+fleck);
      vec3 lichen=mix(vec3(.036,.073,.052),vec3(.255,.334,.15),smoothstep(.47,1.08,grain.g*.64+fleck*.24+.55*wash-.21));
      vec2 road=stoneAt.w<0.?p.zx:p.xz;
      road.x+=.43*sin(road.y*.27);
      vec3 paving=texture2D(lane,road*vec2(.085,.056)+.5).rgb;
      float wear=abs(road.x)+2.*(grain.b-.78)+.85*(fleck-.7);
      float verge=1.-smoothstep(2.,3.7,wear);
      lichen=mix(lichen,paving*1.23,verge*abs(stoneAt.w));
      float nearRock=1.-smoothstep(52.,115.,length(vViewPosition));
      vec3 cliffColor=mix(bedrock*vec3(.67,.78,.85),lichen*(.38+.77*grain.r)*(.84+.36*fleck),peat);
      diffuseColor.rgb=mix(diffuseColor.rgb,cliffColor,nearRock*.91);
      diffuseColor.rgb*=1.-vec3(.62,.54,.43)*soaked*(.59+.42*wash);`,
        )
        .replace(
          "#include <opaque_fragment>",
          `
      // A cool bounce off the water separates the hunter from shaded stone.
      outgoingLight+=nearRock*.028*vec3(.76,.92,1.1);
      #include <opaque_fragment>`,
        );
  };
  return m;
}
