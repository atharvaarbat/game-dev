/** Stands in for the graphics card: takes everything, draws nothing. */
export const renderer = {
  mesh: () => ({}), updateMesh() {}, instanced: () => ({}), updateInstances() {}, level: () => ({}), scatter: () => ({}), free() {}, resetShadows() {},
  plants: { plant() {} }, tread: { wipe() {} },
};
