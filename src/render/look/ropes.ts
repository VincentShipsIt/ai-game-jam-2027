import {
  type Camera,
  Color,
  DoubleSide,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector2,
  Vector3,
  Vector4,
} from "three";
import { T } from "../../sim/tuning";

/**
 * How the ropes of the company look. Widths in CSS pixels, distances in metres from the lens.
 * They are drawn before the player's own cable, which always lies over them.
 */
export const ROPES = {
  tint: "#7f8388",
  /** Width in metres, and the least and most it takes on screen. */
  thick: 0.025,
  least: 1,
  most: 1.5,
  /** How much of a rope shows close by. */
  alpha: 0.4,
  /** From here on they fade, and here they are gone. */
  fade: 20,
  gone: 60,
  /** Share of that which is left at the hook, so that long ropes do not cross the whole sky. */
  tail: 0.35,
  /** Pixels kept clear on each side of the player's cable, and over how many more ropes return. */
  clear: 10,
  soft: 16,
  order: 3,
};

const f = (n: number) => n.toFixed(3);

const a = new Vector3(),
  b = new Vector3();
const NEAR = -0.4;

/**
 * The player's cable on screen, in pixels from the middle of the picture: from x, y to z, w.
 * False when none of it is in front of the lens.
 */
export function onScreen(
  camera: Camera,
  from: Vector3,
  to: Vector3,
  screen: Vector2,
  out: Vector4,
) {
  a.copy(from).applyMatrix4(camera.matrixWorldInverse);
  b.copy(to).applyMatrix4(camera.matrixWorldInverse);
  if (a.z > NEAR && b.z > NEAR) return false;
  if (a.z > NEAR) a.lerp(b, (NEAR - a.z) / (b.z - a.z));
  else if (b.z > NEAR) b.lerp(a, (NEAR - b.z) / (a.z - b.z));
  a.applyMatrix4(camera.projectionMatrix);
  b.applyMatrix4(camera.projectionMatrix);
  out.set((a.x * screen.x) / 2, (a.y * screen.y) / 2, (b.x * screen.x) / 2, (b.y * screen.y) / 2);
  return true;
}

/**
 * A flat ribbon that faces the lens. `head` declares the numbers of one hunter and `shown`.
 * `uniforms` are those shared with the bodies.
 */
export function ropeMaterial(head: string, uniforms: Record<string, { value: unknown }>) {
  const own = {
    screen: { value: new Vector2(1280, 720) },
    tint: { value: new Color(ROPES.tint) },
    cable: { value: new Vector4() },
    /** 1 while the player's cable is out. */
    kept: { value: 0 },
  };
  const material = new ShaderMaterial({
    uniforms: { ...UniformsUtils.clone(UniformsLib.fog), ...uniforms, ...own },
    fog: true,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    forceSinglePass: true,
    vertexShader: `${head}
      uniform vec2 screen;
      varying float alpha, side, far, along;
      varying vec3 onClip;
      #include <fog_pars_vertex>
      void main(){
        float paid=mix(hookWas.w,hookNow.w,between);
        vec3 at=mix(was.xyz,now.xyz,between);
        vec3 hk=mix(hookWas.xyz,hookNow.xyz,between);
        vec3 hip=at+vec3(0.,1.,0.);
        vec3 way=hk-hip; float len=max(length(way),1e-3); way/=len;
        vec3 end=hip+way*len*paid;
        // A rope belongs to the one who holds it. Far from the lens it is not drawn at all.
        float off=length(hip-cameraPosition);
        alpha=side=far=along=0.; onClip=vec3(0.,0.,1.);
        if(paid<.01||now.w<.01||off>${f(ROPES.gone)}){ gl_Position=vec4(2.,2.,2.,1.); return; }
        vec3 go=(now.xyz-was.xyz)*${(1 / T.step).toFixed(1)};
        float k=position.x, bow=4.*k*(1.-k)*len*paid;
        // Tight on a pull, a little bowed on a swing, slack on the way out and back.
        float slack=paid<.999?.07:was.w>3.5?.004:was.w>2.5?.014:.02;
        vec3 p=mix(hip,end,k);
        p.y-=slack*bow;
        p-=clamp(go/40.,-1.,1.)*.012*bow;
        vec3 toEye=cameraPosition-p; float d=length(toEye); far=max(d,off);
        vec3 across=cross(way,toEye);
        across=dot(across,across)<1e-8?vec3(1.,0.,0.):normalize(across);
        float scale=projectionMatrix[1].y*screen.y*.5/max(d,.1);
        float wide=clamp(${f(ROPES.thick)}*scale,${f(ROPES.least)},${f(ROPES.most)});
        // Half a pixel more on each side softens the edge.
        float reach=wide*.5+.5;
        side=position.y;
        alpha=shown(at);
        along=k;
        vec3 c=ward-eye; float t=clamp(dot(p-eye,c)/max(dot(c,c),1e-3),0.,1.);
        alpha*=mix(1.,smoothstep(1.,3.,length(p-eye-c*t)),guard);
        vec4 mvPosition=viewMatrix*vec4(p+across*position.y*reach/scale,1.);
        gl_Position=projectionMatrix*mvPosition;
        onClip=gl_Position.xyw;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform vec3 tint; uniform vec4 cable; uniform float kept; uniform vec2 screen;
      varying float alpha, side, far, along;
      varying vec3 onClip;
      #include <fog_pars_fragment>
      void main(){
        float a=alpha*${f(ROPES.alpha)}*(1.-smoothstep(${f(ROPES.fade)},${f(ROPES.gone)},far));
        a*=(1.-smoothstep(.3,1.,abs(side)))*mix(1.,${f(ROPES.tail)},along);
        if(kept>.5){
          vec2 px=onClip.xy/onClip.z*screen*.5;
          vec2 d=cable.zw-cable.xy;
          float t=clamp(dot(px-cable.xy,d)/max(dot(d,d),1e-3),0.,1.);
          a*=smoothstep(${f(ROPES.clear)},${f(ROPES.clear + ROPES.soft)},length(px-cable.xy-d*t));
        }
        if(a<.004) discard;
        gl_FragColor=vec4(tint,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  return { material, own };
}
