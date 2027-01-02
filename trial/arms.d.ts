type Socket = import("three").Object3D;
type Weapon = { root: Socket; grip: Socket; tip: Socket };
declare module "arms/knives" {
  export function knives(
    level: number,
    material?: import("three").Material,
  ): { left: Weapon; right: Weapon };
}
declare module "arms/lance" {
  export function lance(
    level: number,
    material?: import("three").Material,
  ): Weapon & { grip2: Socket };
}
declare module "arms/sword" {
  export function sword(
    level: number,
    material?: import("three").Material,
  ): Weapon & { grip2: Socket };
}
declare module "arms/winch" {
  export function winch(
    level: { winch: number; cable: number; reel: number },
    material?: import("three").Material,
  ): {
    root: Socket;
    ring: Socket;
    hook: Socket;
    drum: Socket;
    setGuide: (radians: number) => void;
  };
}
declare module "*.glb?inline" {
  const data: string;
  export default data;
}
