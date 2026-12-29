import { encode } from "./encode.js";
onmessage = ({ data: d }) => {
  try { postMessage({ id: d.id, ...encode(d.pictures, d.chr, d.rgb, d.text, d.textColor) }); }
  catch (x) { postMessage({ id: d.id, error: x.message }); }
};
