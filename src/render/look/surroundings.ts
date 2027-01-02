import {
  BackSide,
  CircleGeometry,
  Mesh,
  MeshBasicMaterial,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  type Texture,
  type WebGLRenderer,
} from "three";
import type { Quality } from "../quality";
import { sky } from "../storm";

type Place = "storm" | "hollow" | "drowned";

/** Every map has this size, so that one shader fits them all. */
const SIZE = 128;
/** How strongly each place shines back from what stands in it. */
const STRENGTH: Record<Place, number> = { storm: 1, hollow: 0.55, drowned: 0.5 };

const maps = new WeakMap<WebGLRenderer, Map<Place, Texture>>();

/** The storm sky over a dark sea. Undersides look down into the water, so they stay dark. */
function storm() {
  const scene = new Scene();
  const sea = new Mesh(
    new CircleGeometry(90, 32).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: "#1d2a35" }),
  );
  sea.position.y = -2;
  scene.add(sky(), sea);
  return scene;
}

/** Inside a giant: light through the skin above, dark water below, and the heart far ahead. */
function hall(living: boolean) {
  const scene = new Scene();
  scene.add(
    new Mesh(
      new SphereGeometry(50, 32, 16),
      new ShaderMaterial({
        side: BackSide,
        uniforms: { living: { value: living ? 1 : 0 } },
        vertexShader: `varying vec3 ray;
        void main(){ ray=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
        fragmentShader: `varying vec3 ray; uniform float living;
        void main(){
          vec3 d=normalize(ray);
          vec3 below=mix(vec3(.012,.025,.03),vec3(.03,.022,.045),living);
          vec3 haze=mix(vec3(.08,.14,.16),vec3(.27,.19,.28),living);
          vec3 skin=mix(vec3(.2,.34,.37),vec3(1.05,.42,.43),living);
          // Ribs cut the light from above into bands.
          float ribs=.45+.55*smoothstep(-.35,.5,sin(d.z*11.));
          vec3 c=mix(below,haze,smoothstep(-.12,.1,d.y));
          c=mix(c,skin*ribs,smoothstep(.25,.8,d.y));
          float heart=exp(-18.*(1.-dot(d,normalize(vec3(0.,.12,-1.)))));
          c+=living*vec3(2.6,1.15,.36)*heart;
          gl_FragColor=vec4(c,1.);
        }`,
      }),
    ),
  );
  return scene;
}

/**
 * Lets everything in `scene` reflect the place it stands in. The map is drawn once, before the
 * shaders are built, and then kept: coming or going in a hunt, it would make every shader new.
 * The lightest picture does without it.
 */
export function surround(scene: Scene, renderer: WebGLRenderer, quality: Quality, place: Place) {
  if (!quality.hdr) return;
  const made = maps.get(renderer) ?? new Map<Place, Texture>();
  maps.set(renderer, made);
  let map = made.get(place);
  if (!map) {
    const model = place === "storm" ? storm() : hall(place === "hollow");
    const generator = new PMREMGenerator(renderer);
    map = generator.fromScene(model, 0, 0.1, 100, { size: SIZE }).texture;
    generator.dispose();
    model.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      o.material.dispose();
    });
    made.set(place, map);
  }
  scene.environment = map;
  scene.environmentIntensity = STRENGTH[place];
}
