import { emptyMetaIndex, indexMetas, type MetaIndex } from "../lib/meta-index.js";
import { useNodeTypes } from "./queries.js";

/** Node type metadata by `type@version`, from the cached `GET node-types`. */
export function useMetaIndex(): MetaIndex {
  const { data } = useNodeTypes();
  return data ? indexMetas(data) : emptyMetaIndex();
}
