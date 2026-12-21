/** Metro bundles these as asset files; importing one gives its asset id for expo-asset. */
declare module "*.onnx" {
  const asset: number;
  export default asset;
}
declare module "*.bin" {
  const asset: number;
  export default asset;
}
