export type Player = { id: string; name: string; color: string };
export type EncounterStatus = 'pending'|'caught'|'missed'|'unusable'|'dead'|'boxed';
export type PlayerEncounter = {
  playerId: string;
  pokemonId: number|null;
  /** Optional form-aware display label; old saved adventures remain compatible. */
  pokemonLabel?: string;
  status: EncounterStatus;
  nickname: string;
  rerolls: number;
  history: number[];
  wasCaught?: boolean;
  previousStatus?: EncounterStatus;
  responsiblePlayerId?: string;
  reason?: string;
};
export type EncounterGroup = { id: string; area: string; createdAt: number; players: PlayerEncounter[]; resolved: boolean };
export type LogEntry = { id: string; at: number; text: string; kind: 'roll'|'catch'|'miss'|'death'|'system'|'reroll' };
export type Adventure = { id: string; title: string; game: string; players: Player[]; encounters: EncounterGroup[]; log: LogEntry[]; currentArea: string; createdAt: number; updatedAt: number };
