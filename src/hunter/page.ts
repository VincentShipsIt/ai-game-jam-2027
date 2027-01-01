import { HunterScene } from "../render/hunter-scene";
import { DYES, type Dye } from "../sim/town";
import { openTown } from "../town/store";

const $ = <E extends HTMLElement>(id: string) => document.getElementById(id) as E;
const store = openTown();
const name = $<HTMLInputElement>("name");
const go = $<HTMLButtonElement>("go");

let scene: HunterScene | null = null;
try {
  scene = new HunterScene($<HTMLCanvasElement>("view"));
} catch {
  $("status").textContent = "This browser could not start 3D graphics, which the hunt needs.";
}

const dyes = (Object.keys(DYES) as Dye[]).map((dye) => {
  const label = document.createElement("label");
  const input = document.createElement("input");
  input.type = "radio";
  input.name = "dye";
  input.value = dye;
  input.style.background = DYES[dye];
  input.onchange = () => scene?.dye(DYES[dye]);
  label.append(input, dye[0].toUpperCase() + dye.slice(1));
  $("dyes").append(label);
  return input;
});
function choose(dye: Dye) {
  for (const input of dyes) input.checked = input.value === dye;
  scene?.dye(DYES[dye]);
}
choose("storm");

let touched = false;
$("menu").addEventListener("input", () => {
  touched = true;
});
void store.ready.then(() => {
  const { hunter } = store.read();
  if (!hunter || touched) return;
  name.value = hunter.name;
  choose(hunter.dye);
  go.textContent = "Save and go back";
});

$<HTMLFormElement>("menu").onsubmit = async (e) => {
  e.preventDefault();
  go.disabled = true;
  const why = await store.hunter(name.value, dyes.find((d) => d.checked)!.value);
  go.disabled = false;
  $("status").textContent = why;
  if (!why) location.href = "./index.html";
};
