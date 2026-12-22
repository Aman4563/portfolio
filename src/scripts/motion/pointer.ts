/** Pointer effects only where there is a real hovering, fine pointer: never on touch or other coarse pointers. */
export const finePointer = () => matchMedia("(hover: hover) and (pointer: fine)").matches && !matchMedia("(pointer: coarse)").matches;
