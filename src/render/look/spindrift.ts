import {
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  type Vector3,
} from "three";
import { type Box, random } from "../../sim/boxes";
import { breakLight, weather } from "../storm";

/** Layered sea smoke and downpours. Each bank has a fixed world anchor
 * and a rolling, wind-sheared interior. Only the two spillways move. */
export function spindrift(sea: ShaderMaterial, detail: boolean, outlets: number[]) {
  const rand = random(653);
  const banks: number[] = [];
  for (let i = 0; i < (detail ? 116 : 48); i++) {
    const x = (rand() - 0.5) * 350,
      z = 150 - rand() * 1010;
    const high = i % 4 === 0;
    banks.push(x, high ? 22 + rand() * 43 : rand() * 8, z, high ? 1 : 0);
  }
  for (let i = 0; i < outlets.length; i += 2) banks.push(outlets[i], 2, outlets[i + 1], 2);
  for (let side = 0; side < 2; side++) {
    for (let i = 0; i < 8; i++) banks.push((i - 3.5) * 5, 1 + rand() * 4, rand() * 8, 3 + side);
  }
  // Small, fast streamers skim the surface in front of the distant banks.
  for (let i = 0; i < (detail ? 78 : 19); i++) banks.push(rand(), rand(), rand(), 5);
  const geo = new InstancedBufferGeometry();
  const card = new PlaneGeometry(2, 2);
  geo.index = card.index;
  geo.setAttribute("position", card.attributes.position);
  geo.setAttribute("bank", new InstancedBufferAttribute(new Float32Array(banks), 4));
  const mesh = new Mesh(
    geo,
    new ShaderMaterial({
      depthWrite: false,
      transparent: true,
      uniforms: {
        grain: { value: weather },
        sun: { value: breakLight },
        time: sea.uniforms.time,
        lamp: sea.uniforms.lamp,
        fire: sea.uniforms.fire,
        falls: sea.uniforms.falls,
      },
      vertexShader: `
    attribute vec4 bank;
    uniform vec3 sun,falls[2];
    uniform float time;
    varying vec2 q;
    varying vec3 p;
    varying vec4 mist;
    void main(){
      vec3 centre=bank.xyz;
      if(bank.w>=3.&&bank.w<5.) centre+=falls[int(bank.w)-3];
      float seed=fract(dot(bank.xyz,vec3(.183,.721,.417)));
      float roll=time*(.21+seed*.14)+seed*31.;
      float spray=step(2.,bank.w);
      float rain=step(.5,bank.w)*(1.-spray);
      vec2 extent=mix(vec2(54.,8.),vec2(57.,39.),rain);
      extent=mix(extent,vec2(22.,11.),spray)*(.71+.67*seed);
      centre.x+=sin(roll)*extent.x*.21;
      centre.y+=sin(roll*1.35)*extent.y*.14;
      if(bank.w==5.){
        vec2 drift=vec2(-7.,1.4)*time;
        centre.xz=cameraPosition.xz+(fract(bank.xz+(drift-cameraPosition.xz)/64.)-.5)*64.;
        centre.y=.46+bank.y*1.34+.42*sin(roll*5.);
        extent=vec2(4.+seed*6.,.5+bank.y*1.1);
      }
      vec3 towards=cameraPosition-centre;
      float d=length(towards);
      float light=max(0.,dot(-towards/max(d,.01),sun));
      float a=mix(.199,.089,rain)*smoothstep(19.,76.,d);
      a=mix(a,.26*smoothstep(12.,55.,d),spray);
      if(bank.w==5.)a=.16*smoothstep(5.,14.,d)*(1.-smoothstep(21.,32.,d));
      mist=vec4(seed,rain,a,light*light);
      q=position.xy;
      vec3 right=normalize(vec3(towards.z,0.,-towards.x)+vec3(.0001));
      p=centre+right*q.x*extent.x+vec3(.36,1.,0.)*q.y*extent.y;
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
      fragmentShader: `
    varying vec2 q;
    varying vec3 p;
    varying vec4 mist;
    uniform vec3 lamp;
    uniform vec4 fire;
    uniform float time;
    uniform sampler2D grain;
    void main(){
      vec2 uv=vec2(p.x+.54*p.z,p.y)+vec2(time*4.,-time*1.1);
      uv=uv*vec2(.064,.133)+mist.x*97.;
      vec2 drift=texture2D(grain,uv/256.).rg;
      vec2 billow=texture2D(grain,(uv*2.7+drift+time*.21)/256.).ba;
      float vapour=dot(vec4(drift,billow),vec4(.44,.19,.23,.14));
      float curtains=texture2D(grain,vec2(uv.x*13.-.39*p.y,uv.y*.6+time*2.)/256.).x;
      float mask=1.-smoothstep(.06,1.,dot(q,q)+.62*(.46-vapour));
      float density=smoothstep(.29,.74,vapour+.32*mist.y*(curtains-.5));
      float nearSea=1.-smoothstep(1.,16.,p.y);
      vec3 haze=mix(vec3(.039,.071,.12),vec3(.26,.41,.58),vapour);
      haze+=vec3(1.52,1.16,.71)*mist.w*mist.w*(.18+vapour);
      haze+=vec3(2.4,.61,.09)*fire.w*exp(-.073*distance(p,fire.xyz));
      haze+=vec3(1.,.51,.13)*exp(-.27*distance(p,lamp));
      float alpha=mist.z*mask*density*(.57+.59*nearSea)*smoothstep(-.3,.96,p.y)*smoothstep(5.,11.,distance(p,cameraPosition));
      gl_FragColor=vec4(haze,alpha);
      #include <colorspace_fragment>
    }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = -2;
  return mesh;
}

/** The middle spillway of each flank lands near its forward edge. */
export function spillways(flanks: Box[], bases: Vector3[]) {
  for (let i = 0; i < flanks.length; i++) {
    const flank = flanks[i],
      base = bases[i];
    flank.toWorld(base.set(i ? -44 : 44, flank.half.y, flank.half.z + 9), base).setY(0);
  }
}
