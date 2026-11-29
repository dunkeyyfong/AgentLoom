import { type BasePortType, isListPortType, type PortType, portItemType } from "@agentloom/schema";

/** CSS variable of a port type's colour (§3.3); `list<T>` uses T's colour. */
export function portColor(type: PortType): string {
  return `var(--port-${portItemType(type)})`;
}

/** Whether the handle is drawn with a double ring (lists). */
export const isListPort = (type: PortType): boolean => isListPortType(type);

/** i18n key of the plain type name: `common:portType.<base>` (+ `common:portType.listOf`). */
export function portTypeKey(type: PortType): { base: BasePortType; list: boolean } {
  return { base: portItemType(type), list: isListPortType(type) };
}
