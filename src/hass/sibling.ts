import type { HassEnv, HassStore } from './HassStore';

// The sensor of the same device with this device class: the battery of a robot. Home
// Assistant gives every reading of a device an entity of its own, and the registry
// says which of them belong together. Empty when there is none, or no registry.
export function siblingId(
  store: HassStore,
  { entities }: HassEnv,
  entityId: string,
  deviceClass: string,
): string {
  const device = entities?.[entityId]?.device_id;
  if (!device) return '';
  for (const id in entities) {
    if (entities[id].device_id !== device || !id.startsWith('sensor.')) continue;
    if (store.getEntity(id)?.attributes.device_class === deviceClass) return id;
  }
  return '';
}
