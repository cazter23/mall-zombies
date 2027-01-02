// Area ownership controls purchases; barriers only control physical connections.
// Opening a connection never grants ownership of its other endpoint.
export interface AreaZone {
  open: boolean;
  label?: string;
}

export interface AreaDoor {
  id: string;
  isOpen: boolean;
  connectsZones?: [string, string];
  areaUnlocks?: AreaUnlocks;
  open(options?: { instant?: boolean; light?: boolean }): void;
  reset(): void;
}

export interface AreaUnlocksOptions {
  zones: Record<string, AreaZone>;
  doors: AreaDoor[];
  connections: Record<string, [string, string]>;
}

export interface AreaUnlocks {
  destination(door: AreaDoor): string | null;
  unlock(id: string, options?: { instant?: boolean; bought?: string | null }): string[];
  sealed: boolean;
  openAll(options?: { instant?: boolean; bought?: string | null }): void;
  reset(): void;
}

export function createAreaUnlocks({ zones, doors, connections }: AreaUnlocksOptions): AreaUnlocks {
  const initiallyOpen = new Set(Object.keys(zones).filter(id => zones[id].open));
  for (const door of doors) {
    const endpoints = connections[door.id];
    if (!endpoints || endpoints.length !== 2 || endpoints.some(id => !Object.hasOwn(zones, id))) {
      throw new Error(`Invalid area connection: ${door.id}`);
    }
    door.connectsZones = endpoints;
  }

  // SEALED (arena survival, maps/mall/arenas.js): no door has a destination and nothing unlocks, for the whole run.
  let sealed = false;

  function destination(door: AreaDoor): string | null {
    if (sealed || door.isOpen) return null;
    const [a, b] = door.connectsZones!;
    if (zones[a].open === zones[b].open) return null;
    return zones[a].open ? b : a;
  }

  // instant: every barrier snaps open (a loaded save). bought: the id of the door the player paid at; every OTHER
  // barrier this opens is a free connection and gets the light show (world/shutter.js).
  function unlock(id: string, { instant = false, bought = null }: { instant?: boolean; bought?: string | null } = {}): string[] {
    if (!Object.hasOwn(zones, id)) throw new Error(`Unknown area: ${id}`);
    if (sealed) return [];
    zones[id].open = true;
    const opened: string[] = [];
    for (const door of doors) {
      if (!door.isOpen && door.connectsZones!.every(area => zones[area].open)) {
        door.open({ instant, light: bought !== null && door.id !== bought });
        opened.push(door.id);
      }
    }
    return opened;
  }

  const controller: AreaUnlocks = {
    destination,
    unlock,
    get sealed() { return sealed; },
    set sealed(value: boolean) { sealed = Boolean(value); },
    openAll(options?: { instant?: boolean; bought?: string | null }) {
      for (const id of Object.keys(zones)) unlock(id, options);
    },
    reset() {
      for (const door of doors) door.reset();
      for (const [id, zone] of Object.entries(zones)) zone.open = initiallyOpen.has(id);
    },
  };
  for (const door of doors) door.areaUnlocks = controller;
  return controller;
}
