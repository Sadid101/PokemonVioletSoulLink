"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import confetti from "canvas-confetti";
import {
  Activity,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Heart,
  Link2,
  Plus,
  RefreshCw,
  ScrollText,
  Skull,
  Sparkles,
  Users,
  X,
  Pencil,
  Undo2,
} from "lucide-react";
import {
  AREAS,
  ART,
  SPRITE,
  POOL_NAMES_BY_AREA,
  STARTER_AREA,
  STARTERS,
  normalizePokemonName,
  FORM_LABELS_BY_AREA,
  FIXED_ENCOUNTERS_BY_AREA,
  FIXED_ENCOUNTER_ROWS_BY_AREA,
} from "@/lib/data";
import { Adventure, EncounterGroup, PlayerEncounter } from "@/lib/types";
import {
  eligiblePool,
  logEvent,
  makeAdventure,
  newGroup,
  setPlayerResult,
  updateStatus,
  replacePlayerPokemon,
  reverseGroupDeath,
  renamePlayer,
  uid,
} from "@/lib/game";
import { getSupabase } from "@/lib/supabase";

const STORE = "paldea-soul-link-demo-v1";
type PokemonNames = Record<number, string>;
function PokeImage({
  id,
  large = false,
}: {
  id: number | null;
  large?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  if (!id)
    return <div className={`poke-placeholder ${large ? "large" : ""}`}>?</div>;
  return (
    <img
      className={`poke-img ${large ? "large" : ""}`}
      src={failed ? SPRITE(id) : ART(id)}
      onError={() => {
        if (!failed) setFailed(true);
      }}
      alt={`Pokémon ${id}`}
    />
  );
}
function pretty(s: string) {
  return s.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
function time(t: number) {
  return new Date(t).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}
function matchupSummary(
  types: string[],
  relations: Record<
    string,
    { weak: string[]; resist: string[]; immune: string[] }
  >,
) {
  const attackTypes = [
    "normal",
    "fire",
    "water",
    "electric",
    "grass",
    "ice",
    "fighting",
    "poison",
    "ground",
    "flying",
    "psychic",
    "bug",
    "rock",
    "ghost",
    "dragon",
    "dark",
    "steel",
    "fairy",
  ];
  const weak: string[] = [],
    resist: string[] = [],
    immune: string[] = [];
  for (const attack of attackTypes) {
    let mult = 1;
    for (const defense of types) {
      const r = relations[defense];
      if (!r) continue;
      if (r.immune.includes(attack)) {
        mult = 0;
        break;
      }
      if (r.weak.includes(attack)) mult *= 2;
      if (r.resist.includes(attack)) mult *= 0.5;
    }
    if (mult === 0) immune.push(attack);
    else if (mult > 1) weak.push(`${attack} ×${mult}`);
    else if (mult < 1) resist.push(`${attack} ×${mult}`);
  }
  return { weak, resist, immune };
}

export default function Home() {
  const [runId, setRunId] = useState<string | null>(null);
  const [adventure, setAdventure] = useState<Adventure | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [names, setNames] = useState<PokemonNames>({});
  const [idsByName, setIdsByName] = useState<Record<string, number>>({});
  const [dexIds, setDexIds] = useState<number[]>([]);
  const [pokemonDataState, setPokemonDataState] = useState<
    "loading" | "ready" | "error"
  >("loading");
  const [draftNames, setDraftNames] = useState(["Player 1", "Player 2"]);
  const [draftExtraName, setDraftExtraName] = useState("");
  const [extraName, setExtraName] = useState("");
  const [tab, setTab] = useState<
    "encounters" | "team" | "roster" | "pokedex" | "graveyard" | "log"
  >("encounters");
  const [rolling, setRolling] = useState<string | null>(null);
  const [rollDisplay, setRollDisplay] = useState(25);
  const [copied, setCopied] = useState(false);
  const [localMode, setLocalMode] = useState(false);
  const [search, setSearch] = useState("");
  const [dexArea, setDexArea] = useState("All Paldea");
  const [editTarget, setEditTarget] = useState<{
    groupId: string;
    playerId: string;
  } | null>(null);
  const [deathTarget, setDeathTarget] = useState<{
    groupId: string;
    playerId: string;
    killerId: string;
    reason: string;
  } | null>(null);
  const [lastRolled, setLastRolled] = useState<{
    playerId: string;
    pokemonId: number;
    pokemonLabel?: string;
  } | null>(null);
  const [pokemonTypes, setPokemonTypes] = useState<Record<number, string[]>>(
    {},
  );
  const [typeRelations, setTypeRelations] = useState<
    Record<string, { weak: string[]; resist: string[]; immune: string[] }>
  >({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (tab !== "roster" || !adventure) return;
    const ids = [
      ...new Set(
        adventure.encounters.flatMap((g) =>
          g.players
            .filter(
              (p) =>
                p.pokemonId &&
                p.wasCaught &&
                p.status !== "dead" &&
                p.status !== "unusable",
            )
            .map((p) => p.pokemonId as number),
        ),
      ),
    ].filter((id) => !pokemonTypes[id]);
    let live = true;
    (async () => {
      const pairs = await Promise.all(
        ids.map(async (id) => {
          try {
            const r = await fetch(`https://pokeapi.co/api/v2/pokemon/${id}`);
            if (!r.ok) return [id, []] as const;
            const d = await r.json();
            return [id, d.types.map((x: any) => x.type.name)] as const;
          } catch {
            return [id, []] as const;
          }
        }),
      );
      if (live) {
        const next = Object.fromEntries(pairs);
        setPokemonTypes((old) => ({ ...old, ...next }));
        const typeNames = [...new Set(Object.values(next).flat())].filter(
          (t) => !typeRelations[t],
        );
        const relations = await Promise.all(
          typeNames.map(async (t) => {
            try {
              const r = await fetch(`https://pokeapi.co/api/v2/type/${t}`);
              if (!r.ok)
                return [t, { weak: [], resist: [], immune: [] }] as const;
              const d = await r.json();
              return [
                t,
                {
                  weak: d.damage_relations.double_damage_from.map(
                    (x: any) => x.name,
                  ),
                  resist: d.damage_relations.half_damage_from.map(
                    (x: any) => x.name,
                  ),
                  immune: d.damage_relations.no_damage_from.map(
                    (x: any) => x.name,
                  ),
                },
              ] as const;
            } catch {
              return [t, { weak: [], resist: [], immune: [] }] as const;
            }
          }),
        );
        if (live)
          setTypeRelations((old) => ({
            ...old,
            ...Object.fromEntries(relations),
          }));
      }
    })();
    return () => {
      live = false;
    };
  }, [tab, adventure?.updatedAt]);
  const db = getSupabase();
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const shareUrl =
    typeof window !== "undefined" && adventure
      ? `${window.location.origin}${window.location.pathname}?run=${adventure.id}`
      : "";
  const persist = useCallback(
    async (next: Adventure) => {
      setAdventure(next);
      if (db) {
        const { error: e } = await db.from("adventures").upsert({
          id: next.id,
          data: next,
          updated_at: new Date().toISOString(),
        });
        if (e) setError(`Save failed: ${e.message}`);
      } else {
        setLocalMode(true);
        try {
          const all = JSON.parse(localStorage.getItem(STORE) || "{}");
          all[next.id] = next;
          localStorage.setItem(STORE, JSON.stringify(all));
        } catch {
          setError(
            "Local storage is full. Configure Supabase for persistent shared adventures.",
          );
        }
      }
    },
    [db],
  );
  useEffect(() => {
    setRunId(new URLSearchParams(window.location.search).get("run"));
  }, []);
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [speciesResponse, dexResponse] = await Promise.all([
          fetch("https://pokeapi.co/api/v2/pokemon-species?limit=2000"),
          fetch("https://pokeapi.co/api/v2/pokedex/paldea"),
        ]);
        if (!speciesResponse.ok || !dexResponse.ok)
          throw new Error("PokéAPI did not return the required species data.");
        const [speciesData, dexData] = await Promise.all([
          speciesResponse.json(),
          dexResponse.json(),
        ]);
        if (
          !Array.isArray(speciesData.results) ||
          speciesData.results.length < 1025 ||
          !Array.isArray(dexData.pokemon_entries) ||
          !dexData.pokemon_entries.length
        )
          throw new Error("PokéAPI returned an incomplete species list.");
        const m: PokemonNames = {};
        const reverse: Record<string, number> = {};
        speciesData.results.forEach((species: any) => {
          const id = Number(species.url.split("/").filter(Boolean).pop());
          if (Number.isInteger(id) && id > 0 && id <= 1025) {
            m[id] = pretty(species.name);
            reverse[normalizePokemonName(species.name)] = id;
          }
        });
        const regionalIds = (dexData.pokemon_entries || [])
          .map((entry: any) =>
            Number(entry.pokemon_species.url.split("/").filter(Boolean).pop()),
          )
          .filter((id: number) => Number.isInteger(id));
        if (active) {
          setNames(m);
          setIdsByName(reverse);
          setDexIds(regionalIds);
          setPokemonDataState("ready");
        }
      } catch (e) {
        if (active) {
          setPokemonDataState("error");
          setError(
            e instanceof Error
              ? e.message
              : "Could not load Pokémon reference data. Rolls are disabled until this is fixed.",
          );
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!runId) return;
    let active = true;
    setLoading(true);
    (async () => {
      if (db) {
        const { data, error: e } = await db
          .from("adventures")
          .select("data")
          .eq("id", runId)
          .maybeSingle();
        if (!active) return;
        if (data?.data) {
          {
            const loaded = data.data as Adventure;
            if (
              !loaded.encounters?.length &&
              loaded.currentArea === "South Province (Area One)"
            )
              loaded.currentArea = STARTER_AREA;
            setAdventure(loaded);
          }
          setLocalMode(false);
        } else
          setError(
            e?.message ||
              "Adventure not found. Check the link or create a new adventure.",
          );
      } else {
        try {
          const all = JSON.parse(localStorage.getItem(STORE) || "{}");
          if (active && all[runId]) {
            const loaded = all[runId] as Adventure;
            if (
              !loaded.encounters?.length &&
              loaded.currentArea === "South Province (Area One)"
            )
              loaded.currentArea = STARTER_AREA;
            setAdventure(loaded);
            setLocalMode(true);
          } else if (active)
            setError(
              "This demo adventure is not saved in this browser. Configure Supabase to share adventures between devices.",
            );
        } catch {
          setError("Could not load this adventure.");
        }
      }
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [runId, db]);
  useEffect(() => {
    if (!adventure || !db) return;
    const channel = db
      .channel(`adventure-${adventure.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "adventures",
          filter: `id=eq.${adventure.id}`,
        },
        (payload) => {
          const incoming = (payload.new as any).data as Adventure;
          if (incoming && incoming.updatedAt > adventure.updatedAt)
            setAdventure(incoming);
        },
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "adventures",
          filter: `id=eq.${adventure.id}`,
        },
        (payload) => {
          const incoming = (payload.new as any).data as Adventure;
          if (incoming) setAdventure(incoming);
        },
      )
      .subscribe();
    return () => {
      db.removeChannel(channel);
    };
  }, [adventure?.id, db]);
  const create = async () => {
    const clean = draftNames.map((n) => n.trim()).filter(Boolean);
    if (clean.length < 2) {
      setError("A Soul Link needs at least two players.");
      return;
    }
    const a = makeAdventure(clean);
    await persist(a);
    window.history.replaceState(
      {},
      "",
      `${window.location.pathname}?run=${a.id}`,
    );
    setError("");
  };
  const update = async (fn: (a: Adventure) => Adventure) => {
    if (!adventure) return;
    await persist(fn(adventure));
  };
  // Repair older saves where a trainer was added to the party but not to the current encounter group.
  useEffect(() => {
    if (!adventure) return;
    const group = adventure.encounters.find(
      (g) => g.area === adventure.currentArea,
    );
    if (!group) return;
    const missing = adventure.players.filter(
      (p) => !group.players.some((entry) => entry.playerId === p.id),
    );
    if (!missing.length) return;
    const next: Adventure = {
      ...adventure,
      encounters: adventure.encounters.map((g) =>
        g.id === group.id
          ? {
              ...g,
              resolved: false,
              players: [
                ...g.players,
                ...missing.map((p) => ({
                  playerId: p.id,
                  pokemonId: null,
                  status: "pending" as const,
                  nickname: "",
                  rerolls: 0,
                  history: [],
                })),
              ],
            }
          : g,
      ),
      updatedAt: Date.now(),
    };
    persist(next);
  }, [adventure, persist]);
  const currentGroup = useMemo(
    () => adventure?.encounters.find((g) => g.area === adventure.currentArea),
    [adventure],
  );
  const nameOf = (id: number | null, label?: string) =>
    id ? label || names[id] || `Pokémon #${id}` : "Not rolled";
  const getAreaChoices = (area: string) => {
    const sourceNames =
      area === STARTER_AREA
        ? [...STARTERS]
        : Array.from(
            new Set([
              ...(POOL_NAMES_BY_AREA[area] || []),
              ...(FIXED_ENCOUNTERS_BY_AREA[area] || []),
            ]),
          );
    const choices = sourceNames.map((name) => ({
      name,
      id: idsByName[normalizePokemonName(name)],
      label: FORM_LABELS_BY_AREA[area]?.[name] || name,
    }));
    const missing = choices
      .filter((choice) => typeof choice.id !== "number")
      .map((choice) => choice.name);
    const outsideRegionalDex = choices
      .filter(
        (choice) =>
          typeof choice.id === "number" &&
          dexIds.length > 0 &&
          !dexIds.includes(choice.id),
      )
      .map((choice) => choice.name);
    return {
      choices: choices.filter(
        (choice): choice is { name: string; id: number; label: string } =>
          typeof choice.id === "number",
      ),
      missing,
      outsideRegionalDex,
    };
  };
  const getAreaPool = (area: string) =>
    getAreaChoices(area).choices.map((choice) => choice.id);
  const encounterWhere = (area: string, label: string) => {
    const choice =
      getAreaChoices(area).choices.find((item) => item.label === label) ||
      getAreaChoices(area).choices.find(
        (item) =>
          normalizePokemonName(item.name) === normalizePokemonName(label),
      );
    const species = choice?.name || label.split(" (")[0];
    const wild = (POOL_NAMES_BY_AREA[area] || []).includes(species);
    const fixed = (FIXED_ENCOUNTER_ROWS_BY_AREA[area] || []).some(
      (row) => normalizePokemonName(row.name) === normalizePokemonName(species),
    );
    return wild && fixed
      ? "Wild and fixed encounter"
      : fixed
        ? "Fixed encounter"
        : "Wild encounter";
  };
  const sourceForArea = (area: string) =>
    area === STARTER_AREA
      ? {
          label: "Starter selection",
          url: "https://bulbapedia.bulbagarden.net/wiki/Starter_Pok%C3%A9mon",
          detail: "The three Paldea starters.",
        }
      : AREAS.find((a) => a === area);
  const labelForAreaPokemon = (area: string, id: number) =>
    getAreaChoices(area).choices.find((choice) => choice.id === id)?.label ||
    nameOf(id);
  const roll = async (group: EncounterGroup, player: PlayerEncounter) => {
    if (!adventure || rolling) return;
    if (!player?.playerId) {
      setError(
        "This trainer is not part of the selected encounter link yet. Refresh the adventure and try again.",
      );
      return;
    }
    if (pokemonDataState === "loading") {
      setError(
        "Pokémon reference data is still loading. Please try again in a moment.",
      );
      return;
    }
    if (pokemonDataState === "error") {
      setError(
        "Pokémon reference data failed to load. Rolls are disabled to avoid an incomplete pool.",
      );
      return;
    }
    const resolved = getAreaChoices(group.area);
    if (resolved.missing.length) {
      setError(
        `Data integrity check failed for ${group.area}. These names could not be resolved: ${resolved.missing.join(", ")}. No Pokémon were rolled.`,
      );
      return;
    }
    if (resolved.outsideRegionalDex.length) {
      setError(
        `Data integrity check failed for ${group.area}. These entries are not in the Paldea Pokédex: ${resolved.outsideRegionalDex.join(", ")}. No Pokémon were rolled.`,
      );
      return;
    }
    let pool = eligiblePool(
      adventure,
      group.area,
      player.playerId,
      resolved.choices.map((choice) => choice.id),
    );
    if (player.pokemonId && pool.length > 1)
      pool = pool.filter((id) => id !== player.pokemonId);
    if (!pool.length) {
      setError(
        `No eligible Pokémon remain in ${group.area} for ${adventure.players.find((p) => p.id === player.playerId)?.name || "this player"}.`,
      );
      return;
    }
    setError("");
    setRolling(player.playerId);
    setLastRolled(null);
    let ticks = 0;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    if (timer.current) clearTimeout(timer.current);
    const step = () => {
      ticks++;
      setRollDisplay(pool[Math.floor(Math.random() * pool.length)]);
      if (ticks >= 28) {
        timer.current = null;
        setRollDisplay(picked);
        setRolling(null);
        const pickedLabel =
          resolved.choices.find((choice) => choice.id === picked)?.label ||
          nameOf(picked);
        setLastRolled({
          playerId: player.playerId,
          pokemonId: picked,
          pokemonLabel: pickedLabel,
        });
        const base = adventure.encounters.some((g) => g.id === group.id)
          ? adventure
          : { ...adventure, encounters: [...adventure.encounters, group] };
        const next = setPlayerResult(
          base,
          group.id,
          player.playerId,
          picked,
          pickedLabel,
        );
        persist(next);
        confetti({
          particleCount: 110,
          spread: 78,
          origin: { y: 0.62 },
          colors: ["#a78bfa", "#38bdf8", "#fb923c", "#facc15", "#4ade80"],
        });
        return;
      }
      timer.current = setTimeout(step, ticks > 19 ? 175 : 65);
    };
    timer.current = setTimeout(step, 65);
  };
  const changeStatus = async (
    g: EncounterGroup,
    p: PlayerEncounter,
    s: "caught" | "missed" | "dead" | "boxed",
  ) => {
    if (!adventure) return;
    if (s === "dead") {
      setDeathTarget({
        groupId: g.id,
        playerId: p.playerId,
        killerId: p.playerId,
        reason: `${nameOf(p.pokemonId, p.pokemonLabel)} fainted.`,
      });
      return;
    }
    const nickname =
      s === "caught"
        ? window.prompt(
            `Nickname for ${nameOf(p.pokemonId, p.pokemonLabel)}? (Optional)`,
          ) || ""
        : undefined;
    await update((a) =>
      updateStatus(
        a,
        g.id,
        p.playerId,
        s,
        nickname,
        nameOf(p.pokemonId, p.pokemonLabel),
      ),
    );
  };
  const confirmDeath = async () => {
    if (!deathTarget || !adventure) return;
    const g = adventure.encounters.find((x) => x.id === deathTarget.groupId);
    const p = g?.players.find((x) => x.playerId === deathTarget.playerId);
    if (!g || !p) return;
    await update((a) =>
      updateStatus(
        a,
        g.id,
        p.playerId,
        "dead",
        undefined,
        nameOf(p.pokemonId, p.pokemonLabel),
        deathTarget.killerId,
        deathTarget.reason,
      ),
    );
    setDeathTarget(null);
  };
  const rename = async (playerId: string) => {
    if (!adventure) return;
    const old = adventure.players.find((p) => p.id === playerId);
    if (!old) return;
    const next = window.prompt("Edit player name:", old.name);
    if (next?.trim()) await update((a) => renamePlayer(a, playerId, next));
  };
  const reverseDeath = async (g: EncounterGroup) => {
    await update((a) => reverseGroupDeath(a, g.id));
  };
  const editPokemon = async (
    g: EncounterGroup,
    p: PlayerEncounter,
    nextId: number,
  ) => {
    if (!adventure) return;
    const nextLabel = labelForAreaPokemon(g.area, nextId);
    await update((a) =>
      replacePlayerPokemon(
        a,
        g.id,
        p.playerId,
        nextId,
        nextLabel,
        nameOf(p.pokemonId, p.pokemonLabel),
      ),
    );
    setEditTarget(null);
  };
  const selectArea = async (area: string) => {
    setLastRolled(null);
    setEditTarget(null);
    await update((a) => ({ ...a, currentArea: area, updatedAt: Date.now() }));
  };
  const copyLink = async () => {
    if (!shareUrl) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  const addPlayer = async () => {
    if (!adventure || !extraName.trim()) return;
    const colors = [
      "#a78bfa",
      "#38bdf8",
      "#fb923c",
      "#4ade80",
      "#f472b6",
      "#facc15",
    ];
    const p = {
      id: uid(),
      name: extraName.trim(),
      color: colors[adventure.players.length % colors.length],
    };
    await update((a) => {
      const current = a.encounters.find((g) => g.area === a.currentArea);
      const encounters = current
        ? a.encounters.map((g) =>
            g.id === current.id
              ? {
                  ...g,
                  resolved: false,
                  players: g.players.some((entry) => entry.playerId === p.id)
                    ? g.players
                    : [
                        ...g.players,
                        {
                          playerId: p.id,
                          pokemonId: null,
                          status: "pending" as const,
                          nickname: "",
                          rerolls: 0,
                          history: [],
                        },
                      ],
                }
              : g,
          )
        : a.encounters;
      return logEvent(
        { ...a, players: [...a.players, p], encounters },
        `${p.name} joined the adventure and can roll in ${a.currentArea}.`,
        "system",
      );
    });
    setExtraName("");
  };
  const caught = (playerId: string) =>
    adventure?.encounters.flatMap((g) =>
      g.players.filter((p) => p.playerId === playerId && p.status === "caught"),
    ) || [];
  const removePlayer = async (playerId: string) => {
    if (!adventure || adventure.players.length <= 2) return;
    const person = adventure.players.find((p) => p.id === playerId);
    if (!person) return;
    if (
      !window.confirm(
        `Remove ${person.name} and their encounter records from this adventure?`,
      )
    )
      return;
    const encounters = adventure.encounters.map((g) => ({
      ...g,
      players: g.players.filter((p) => p.playerId !== playerId),
    }));
    await update((a) =>
      logEvent(
        {
          ...a,
          players: a.players.filter((p) => p.id !== playerId),
          encounters,
        },
        `${person.name} was removed from the adventure.`,
        "system",
      ),
    );
  };
  const dexBase =
    dexArea === "All Paldea"
      ? dexIds.length
        ? dexIds
        : Object.values(POOL_NAMES_BY_AREA).flatMap((a) =>
            a
              .map((n) => idsByName[normalizePokemonName(n)])
              .filter((id): id is number => typeof id === "number"),
          )
      : getAreaPool(dexArea);
  const allPokemon = [...new Set(dexBase)].filter((id) =>
    (names[id] || "").toLowerCase().includes(search.toLowerCase()),
  );
  if (!adventure && !runId)
    return (
      <main className="landing">
        <div className="landing-glow" />
        <nav className="topbar">
          <div className="brand">
            <span className="brand-mark">◉</span> SOUL<span>LINK</span>
          </div>
          <div className="nav-pill">POKÉMON VIOLET EDITION</div>
        </nav>
        <section className="hero">
          <div className="eyebrow">
            <Sparkles size={14} /> YOUR PALDEA ADVENTURE STARTS HERE
          </div>
          <h1>
            One journey.
            <br />
            <em>Two or more</em> trainers.
          </h1>
          <p className="hero-copy">
            A shared Soul Link Nuzlocke tracker for your Pokémon Violet
            adventure. Roll encounters, link your fates, and see every twist
            unfold together.
          </p>
          <div className="create-card">
            <div className="card-heading">
              <div>
                <div className="section-kicker">NEW ADVENTURE</div>
                <h2>Gather your party</h2>
              </div>
              <div className="party-count">
                <Users size={15} /> {draftNames.filter((n) => n.trim()).length}{" "}
                players
              </div>
            </div>
            <div className="player-inputs">
              {draftNames.map((n, i) => (
                <div className="player-input" key={i}>
                  <span className={`player-dot dot-${i % 6}`}>{i + 1}</span>
                  <input
                    value={n}
                    onChange={(e) =>
                      setDraftNames((old) =>
                        old.map((v, j) => (i === j ? e.target.value : v)),
                      )
                    }
                    placeholder={`Player ${i + 1}`}
                    aria-label={`Player ${i + 1} name`}
                  />
                  {draftNames.length > 2 && (
                    <button
                      className="icon-btn"
                      aria-label={`Remove Player ${i + 1}`}
                      onClick={() =>
                        setDraftNames((old) =>
                          old.length > 2 ? old.filter((_, j) => j !== i) : old,
                        )
                      }
                    >
                      <X size={15} />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <div className="add-row">
              <input
                value={draftExtraName}
                onChange={(e) => setDraftExtraName(e.target.value)}
                onKeyDown={(e) =>
                  e.key === "Enter" &&
                  (setDraftNames((old) => [
                    ...old,
                    draftExtraName.trim() || `Player ${old.length + 1}`,
                  ]),
                  setDraftExtraName(""))
                }
                placeholder="Add another trainer..."
              />
              <button
                className="text-button"
                onClick={() => {
                  setDraftNames((old) => [
                    ...old,
                    draftExtraName.trim() || `Player ${old.length + 1}`,
                  ]);
                  setDraftExtraName("");
                }}
              >
                <Plus size={15} /> Add
              </button>
            </div>
            <button className="primary-button full" onClick={create}>
              <span>Create shared adventure</span>
              <span>↗</span>
            </button>
            <div className="secure-note">
              <span className="green-dot" /> No accounts needed · 2 player
              minimum · Add more anytime
            </div>
          </div>
          <div className="hero-foot">
            <span>PALDEA REGION</span>
            <span>·</span>
            <span>SCARLET & VIOLET</span>
            <span>·</span>
            <span>SOUL LINK RULESET</span>
          </div>
        </section>
        <footer className="landing-footer">
          MADE FOR TRAINERS WHO RISK IT ALL <span>✦</span>
        </footer>
      </main>
    );
  if (loading)
    return (
      <main className="loading-screen">
        <div className="pokeball-loader" />
        <p>Opening your adventure...</p>
      </main>
    );
  if (!adventure)
    return (
      <main className="loading-screen">
        <div className="error-card">
          <div className="brand">
            SOUL<span>LINK</span>
          </div>
          <h2>Adventure unavailable</h2>
          <p>{error || "This adventure could not be found."}</p>
          <a className="primary-button" href="/">
            Create an adventure
          </a>
        </div>
      </main>
    );
  return (
    <main className="app-shell">
      <header className="app-header">
        <a className="brand" href="/">
          <span className="brand-mark">◉</span> SOUL<span>LINK</span>
        </a>
        <div className="header-center">
          <span className="live-dot" />
          {db ? "LIVE ADVENTURE" : "LOCAL DEMO"}{" "}
          <span className="header-sep">/</span> {adventure.game.toUpperCase()}
        </div>
        <button className="share-button" onClick={copyLink}>
          <Link2 size={15} />
          {copied ? "Copied!" : "Share adventure"}
          <Copy size={13} />
        </button>
      </header>
      <div className="app-content">
        <div className="adventure-heading">
          <div>
            <div className="breadcrumb">
              PALDEA REGION <span>/</span> ADVENTURE
            </div>
            <h1>{adventure.title}</h1>
            <p>
              {adventure.players.length} trainers · Started{" "}
              {new Date(adventure.createdAt).toLocaleDateString()}
            </p>
          </div>
          <div className="heading-stats">
            <div>
              <strong>{adventure.encounters.length}</strong>
              <span>AREAS VISITED</span>
            </div>
            <div>
              <strong>
                {adventure.encounters.reduce(
                  (n, g) =>
                    n + g.players.filter((p) => p.status === "caught").length,
                  0,
                )}
              </strong>
              <span>POKÉMON CAUGHT</span>
            </div>
            <div>
              <strong>
                {adventure.encounters.reduce(
                  (n, g) =>
                    n + g.players.filter((p) => p.status === "dead").length,
                  0,
                )}
              </strong>
              <span>LINKED LOSSES</span>
            </div>
          </div>
        </div>
        {localMode && (
          <div className="demo-warning">
            <span>ⓘ</span> Local demo mode: this adventure is saved only in this
            browser. Configure Supabase to share live updates across devices.{" "}
            <button
              onClick={() =>
                setError(
                  "Add your Supabase URL and anon key to .env.local, then restart the app.",
                )
              }
            >
              Setup info
            </button>
          </div>
        )}
        {error && (
          <div className="inline-error">
            {error}
            <button onClick={() => setError("")}>
              <X size={14} />
            </button>
          </div>
        )}
        <section className="player-strip">
          <div className="strip-label">YOUR TRAINERS</div>
          {adventure.players.map((p, i) => (
            <div className="trainer-chip" key={p.id}>
              <span
                className="trainer-avatar"
                style={{ "--player-color": p.color } as CSSProperties}
              >
                {p.name.slice(0, 1).toUpperCase()}
              </span>
              <div>
                <strong>{p.name}</strong>
                <small>
                  {caught(p.id).length} caught ·{" "}
                  {
                    adventure.encounters
                      .flatMap((g) => g.players)
                      .filter((x) => x.playerId === p.id && x.status === "dead")
                      .length
                  }{" "}
                  dead
                </small>
              </div>
              <button
                className="icon-btn"
                title={`Edit ${p.name}`}
                onClick={() => rename(p.id)}
              >
                <Pencil size={13} />
              </button>
              {adventure.players.length > 2 && (
                <button
                  className="icon-btn"
                  title={`Remove ${p.name}`}
                  onClick={() => removePlayer(p.id)}
                >
                  <X size={13} />
                </button>
              )}
            </div>
          ))}
          <div className="add-trainer">
            <input
              value={extraName}
              onChange={(e) => setExtraName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addPlayer()}
              placeholder="Add trainer"
            />
            <button onClick={addPlayer} title="Add trainer">
              <Plus size={16} />
            </button>
          </div>
        </section>
        <nav className="tabs">
          {(
            [
              { id: "encounters", label: "Encounters", icon: Sparkles },
              { id: "team", label: "Linked teams", icon: Heart },
              { id: "roster", label: "Roster", icon: Users },
              { id: "pokedex", label: "Paldea Pokédex", icon: Activity },
              { id: "graveyard", label: "Graveyard", icon: Skull },
              { id: "log", label: "Adventure log", icon: ScrollText },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              className={tab === t.id ? "active" : ""}
              onClick={() => setTab(t.id)}
            >
              <t.icon size={16} />
              {t.label}
              {t.id === "log" && (
                <span className="tab-count">{adventure.log.length}</span>
              )}
            </button>
          ))}
        </nav>
        {tab === "encounters" && (
          <div className="main-grid">
            <section className="encounter-panel">
              <div className="panel-top">
                <div>
                  <div className="section-kicker">WILD ENCOUNTER GENERATOR</div>
                  <h2>Choose your area</h2>
                </div>
                <div className="area-select-wrap">
                  <select
                    value={adventure.currentArea}
                    onChange={(e) => selectArea(e.target.value)}
                  >
                    {AREAS.map((a) => (
                      <option key={a}>{a}</option>
                    ))}
                  </select>
                  <ChevronDown size={15} />
                </div>
              </div>
              {/* <div className="data-warning">
                <strong>Pokémon Violet encounter pool</strong>
                <span>
                  The pool combines the Violet wild Pokémon list and the fixed
                  Pokémon listed for this location in Bulbapedia. Duplicate
                  species are counted once; each eligible species has equal
                  odds.{" "}
                  <a
                    href={sourceForArea(adventure.currentArea).url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Bulbapedia source ↗
                  </a>
                  {` Fixed entries: ${(FIXED_ENCOUNTERS_BY_AREA[adventure.currentArea] || []).length}.`}
                </span>
              </div> */}
              <div className="encounter-stage">
                <div className="stage-glow" />
                <div className="stage-label">
                  {rolling
                    ? `ROLLING FOR ${adventure.players.find((p) => p.id === rolling)?.name.toUpperCase() || "TRAINER"}`
                    : lastRolled
                      ? `${adventure.players.find((p) => p.id === lastRolled.playerId)?.name.toUpperCase() || "TRAINER"}’S LATEST ROLL`
                      : currentGroup
                        ? "CURRENT AREA ENCOUNTERS"
                        : "READY FOR AN ENCOUNTER"}
                </div>
                <PokeImage
                  id={
                    rolling
                      ? rollDisplay
                      : (lastRolled?.pokemonId ??
                        currentGroup?.players.find((p) => p.pokemonId)
                          ?.pokemonId ??
                        null)
                  }
                  large
                />
                <div className="stage-name">
                  {rolling
                    ? nameOf(rollDisplay)
                    : lastRolled
                      ? nameOf(lastRolled.pokemonId, lastRolled.pokemonLabel)
                      : currentGroup?.players.find((p) => p.pokemonId)
                        ? nameOf(
                            currentGroup.players.find((p) => p.pokemonId)!
                              .pokemonId,
                            currentGroup.players.find((p) => p.pokemonId)!
                              .pokemonLabel,
                          )
                        : "Who will appear?"}
                </div>
                <div className="stage-sub">
                  {rolling ? (
                    "The eligible Pokémon from this area are being drawn..."
                  ) : lastRolled ? (
                    <>
                      {encounterWhere(
                        adventure.currentArea,
                        lastRolled.pokemonLabel || nameOf(lastRolled.pokemonId),
                      )}{" "}
                      ·{" "}
                      {/* <a
                        href={sourceForArea(adventure.currentArea).url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Bulbapedia location details ↗
                      </a> */}
                    </>
                  ) : currentGroup ? (
                    "Each trainer rolls separately; each result is shown beside their name."
                  ) : (
                    "Select a trainer below to begin"
                  )}
                </div>
              </div>
              <div className="encounter-player-list">
                {adventure.players.map((player, i) => {
                  const entry =
                    currentGroup?.players.find(
                      (p) => p.playerId === player.id,
                    ) ??
                    (!currentGroup
                      ? {
                          playerId: player.id,
                          pokemonId: null,
                          status: "pending" as const,
                          nickname: "",
                          rerolls: 0,
                          history: [],
                        }
                      : undefined);
                  const canRoll =
                    !!entry && !rolling && entry.status === "pending";
                  return (
                    <div className="encounter-player-row" key={player.id}>
                      <div className="encounter-player">
                        <span
                          className="trainer-avatar small"
                          style={
                            { "--player-color": player.color } as CSSProperties
                          }
                        >
                          {player.name.slice(0, 1).toUpperCase()}
                        </span>
                        {entry?.pokemonId && <PokeImage id={entry.pokemonId} />}
                        <div>
                          <strong>{player.name}</strong>
                          <small>
                            {entry?.pokemonId
                              ? nameOf(entry.pokemonId, entry.pokemonLabel)
                              : "Awaiting encounter"}
                          </small>
                        </div>
                      </div>
                      {entry?.pokemonId && (
                        <span className={`status-tag ${entry.status}`}>
                          {entry.status}
                        </span>
                      )}
                      {entry?.pokemonId && entry.status === "pending" && (
                        <>
                          <button
                            className="mini-result-button catch"
                            onClick={() =>
                              changeStatus(currentGroup!, entry, "caught")
                            }
                          >
                            <Check size={12} />
                            Caught
                          </button>
                          <button
                            className="mini-result-button miss"
                            onClick={() =>
                              changeStatus(currentGroup!, entry, "missed")
                            }
                          >
                            Missed
                          </button>
                        </>
                      )}
                      {entry &&
                      (!entry.pokemonId || entry.status === "pending") ? (
                        <button
                          className="roll-button"
                          disabled={!!rolling || !canRoll}
                          onClick={() => {
                            const g =
                              currentGroup ||
                              newGroup(adventure, adventure.currentArea);
                            const playerEntry = g.players.find(
                              (p) => p.playerId === player.id,
                            );
                            if (!playerEntry) {
                              setError(
                                "This trainer is not part of this encounter link.",
                              );
                              return;
                            }
                            if (!currentGroup)
                              persist({
                                ...adventure,
                                encounters: [...adventure.encounters, g],
                              });
                            roll(g, playerEntry);
                          }}
                        >
                          <RefreshCw size={14} />
                          {entry.pokemonId ? "Reroll" : "Roll"}
                        </button>
                      ) : entry?.status === "caught" ? (
                        <span className="done-label">
                          <Check size={14} /> Caught
                        </span>
                      ) : !entry ? (
                        <span className="done-label">
                          Not part of this link
                        </span>
                      ) : null}
                      {entry?.pokemonId && (
                        <button
                          className="mini-result-button"
                          onClick={() =>
                            setEditTarget(
                              editTarget?.groupId === currentGroup?.id &&
                                editTarget?.playerId === player.id
                                ? null
                                : {
                                    groupId: currentGroup!.id,
                                    playerId: player.id,
                                  },
                            )
                          }
                        >
                          Edit
                        </button>
                      )}
                      {editTarget?.groupId === currentGroup?.id &&
                        editTarget?.playerId === player.id && (
                          <select
                            className="edit-pokemon-select"
                            value={entry?.pokemonId || ""}
                            onChange={(e) =>
                              editPokemon(
                                currentGroup!,
                                entry!,
                                Number(e.target.value),
                              )
                            }
                          >
                            {getAreaChoices(currentGroup!.area).choices.map(
                              (choice) => (
                                <option key={choice.id} value={choice.id}>
                                  {choice.label}
                                </option>
                              ),
                            )}
                          </select>
                        )}
                    </div>
                  );
                })}
              </div>
              <div className="rule-note">
                <span>✦</span> Each trainer rolls once per area. Rerolls are
                allowed and logged. A caught Pokémon cannot be rolled again by
                that same trainer (unless it has died).
              </div>
            </section>
            <aside className="side-column">
              <section className="side-card">
                <div className="side-card-head">
                  <div>
                    <div className="section-kicker">SOUL LINK RULES</div>
                    <h3>One fate, shared</h3>
                  </div>
                  <Heart size={19} className="pink-icon" />
                </div>
                <div className="rule-list">
                  <div>
                    <span className="rule-icon">⛓</span>
                    <p>
                      <strong>Linked encounters</strong>
                      <small>
                        All trainers' Pokémon in an area form one linked group.
                      </small>
                    </p>
                  </div>
                  <div>
                    <span className="rule-icon">⊘</span>
                    <p>
                      <strong>Missed encounter</strong>
                      <small>
                        If one trainer misses, every Pokémon in that area's link
                        becomes unusable.
                      </small>
                    </p>
                  </div>
                  <div>
                    <span className="rule-icon">☠</span>
                    <p>
                      <strong>Faint = group death</strong>
                      <small>
                        If one linked Pokémon faints, the entire linked group
                        dies.
                      </small>
                    </p>
                  </div>
                  <div>
                    <span className="rule-icon">↻</span>
                    <p>
                      <strong>Species clause</strong>
                      <small>
                        Each trainer's caught species are excluded from their
                        future rolls.
                      </small>
                    </p>
                  </div>
                </div>
              </section>
              <section className="side-card recent-card">
                <div className="side-card-head">
                  <div>
                    <div className="section-kicker">LATEST ACTIVITY</div>
                    <h3>Adventure log</h3>
                  </div>
                  <button className="subtle-link" onClick={() => setTab("log")}>
                    View all <ExternalLink size={12} />
                  </button>
                </div>
                {adventure.log.slice(0, 4).map((l) => (
                  <div className="mini-log" key={l.id}>
                    <span className={`log-dot ${l.kind}`} />
                    <div>
                      <p>{l.text}</p>
                      <small>{time(l.at)}</small>
                    </div>
                  </div>
                ))}
                {!adventure.log.length && (
                  <p className="empty-copy">
                    Your adventure's story will appear here.
                  </p>
                )}
              </section>
            </aside>
          </div>
        )}
        {tab === "team" && (
          <section className="content-panel">
            <div className="panel-top">
              <div>
                <div className="section-kicker">YOUR SOUL LINK ROSTER</div>
                <h2>Linked teams</h2>
              </div>
              <span className="muted">Grouped by encounter area</span>
            </div>
            {adventure.encounters.length === 0 ? (
              <div className="empty-state">
                <Heart size={28} />
                <h3>No links yet</h3>
                <p>
                  Roll your first encounter to start building your linked teams.
                </p>
              </div>
            ) : (
              adventure.encounters.map((g) => (
                <div className="team-group" key={g.id}>
                  <div className="team-group-head">
                    <strong>{g.area}</strong>
                    <span>{g.resolved ? "Resolved" : "In progress"}</span>
                  </div>
                  <div className="team-grid">
                    {g.players.map((p) => {
                      const player = adventure.players.find(
                        (x) => x.id === p.playerId,
                      )!;
                      return (
                        <div
                          className={`team-pokemon ${p.status}`}
                          key={p.playerId}
                        >
                          <PokeImage id={p.pokemonId} />
                          <div>
                            <strong>
                              {p.nickname ||
                                nameOf(p.pokemonId, p.pokemonLabel)}
                            </strong>
                            <small>
                              {player.name} · {p.status}
                            </small>
                          </div>
                          {p.status === "caught" && (
                            <button
                              className="tiny-action danger"
                              onClick={() => changeStatus(g, p, "dead")}
                              title="Mark fainted"
                            >
                              <Skull size={15} />
                            </button>
                          )}
                          {p.status === "dead" && (
                            <button
                              className="tiny-action"
                              onClick={() => reverseDeath(g)}
                              title="Reverse linked death"
                            >
                              <Undo2 size={15} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </section>
        )}
        {tab === "roster" && (
          <section className="content-panel">
            <div className="panel-top">
              <div>
                <div className="section-kicker">AVAILABLE POKÉMON</div>
                <h2>Player roster</h2>
                <p className="panel-description">
                  Choose up to six caught Pokémon for each active team. The rest
                  remain in the box; dead Pokémon are excluded.
                </p>
              </div>
            </div>
            {adventure.players.map((player) => {
              const owned = adventure.encounters.flatMap((g) =>
                g.players
                  .filter(
                    (p) =>
                      p.playerId === player.id &&
                      p.pokemonId &&
                      p.wasCaught &&
                      p.status !== "dead" &&
                      p.status !== "unusable",
                  )
                  .map((p) => ({ g, p })),
              );
              const active = owned.filter(({ p }) => p.status === "caught");
              const boxed = owned.filter(({ p }) => p.status === "boxed");
              return (
                <div className="team-group" key={player.id}>
                  <div className="team-group-head">
                    <strong>{player.name}</strong>
                    <span>
                      {active.length}/6 active · {boxed.length} boxed
                    </span>
                  </div>
                  <div className="team-grid">
                    {owned.map(({ g, p }) => (
                      <div className="team-pokemon" key={g.id}>
                        <PokeImage id={p.pokemonId} />
                        <div>
                          <strong>
                            {p.nickname || nameOf(p.pokemonId, p.pokemonLabel)}
                          </strong>
                          <small>
                            {g.area} ·{" "}
                            {p.status === "boxed" ? "Box" : "Current team"} ·{" "}
                            {(pokemonTypes[p.pokemonId!] || []).join(" / ") ||
                              "Loading types…"}
                            {pokemonTypes[p.pokemonId!]?.length > 0 && (
                              <>
                                <br />
                                {(() => {
                                  const m = matchupSummary(
                                    pokemonTypes[p.pokemonId!],
                                    typeRelations,
                                  );
                                  return `Weak: ${m.weak.join(", ") || "—"} · Resist: ${m.resist.join(", ") || "—"} · Immune: ${m.immune.join(", ") || "—"}`;
                                })()}
                              </>
                            )}
                          </small>
                        </div>
                        <button
                          className="mini-result-button"
                          onClick={() => {
                            if (p.status === "boxed" && active.length >= 6) {
                              setError(
                                `${player.name} already has six Pokémon on the team.`,
                              );
                              return;
                            }
                            update((a) => {
                              const encounters = a.encounters.map((group) =>
                                group.id === g.id
                                  ? {
                                      ...group,
                                      players: group.players.map((x) =>
                                        x.playerId === player.id
                                          ? {
                                              ...x,
                                              // status:
                                              //   x.status === "boxed"
                                              //     ? "caught"
                                              //     : "boxed",
                                            }
                                          : x,
                                      ),
                                    }
                                  : group,
                              );
                              return logEvent(
                                { ...a, encounters },
                                `${p.nickname || nameOf(p.pokemonId, p.pokemonLabel)} moved ${p.status === "boxed" ? "to the team" : "to the box"} for ${player.name}.`,
                                "system",
                              );
                            });
                          }}
                        >
                          {p.status === "boxed" ? "Add to team" : "Move to box"}
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="rule-note">
                    Type matchup reference: Pokémon types are loaded from
                    PokéAPI. Use the type labels above to plan resistances and
                    weaknesses; full combined-team matchup coverage is not yet
                    calculated in this build.
                  </div>
                  {!owned.length && (
                    <p className="empty-copy">
                      No living caught Pokémon yet. Catch encounters to build
                      this roster.
                    </p>
                  )}
                </div>
              );
            })}
          </section>
        )}
        {tab === "pokedex" && (
          <section className="content-panel">
            <div className="panel-top">
              <div>
                <div className="section-kicker">PALDEA REGIONAL DEX</div>
                <h2>Pokédex</h2>
                <p className="panel-description">
                  Browse the Paldea Pokédex or filter it to Pokémon available in
                  a specific area. Sprites and names load from PokéAPI.
                </p>
              </div>
              <div className="dex-progress">
                {
                  new Set(
                    adventure.encounters
                      .flatMap((g) =>
                        g.players
                          .filter((p) => p.status === "caught")
                          .map((p) => p.pokemonId),
                      )
                      .filter((id): id is number => id !== null),
                  ).size
                }{" "}
                <span>/ {dexIds.length || 400} caught</span>
              </div>
            </div>
            <div className="dex-area-filter">
              <label htmlFor="dex-area">Show Pokémon available in</label>
              <select
                id="dex-area"
                value={dexArea}
                onChange={(e) => setDexArea(e.target.value)}
              >
                <option>All Paldea</option>
                {AREAS.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </div>
            <div className="search-box">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Pokémon..."
              />
              <span>⌕</span>
            </div>
            <div className="dex-grid">
              {allPokemon.map((id) => {
                const owners = adventure.players.filter((p) =>
                  caught(p.id).some((x) => x.pokemonId === id),
                );
                return (
                  <div
                    className={`dex-card ${owners.length ? "owned" : ""}`}
                    key={id}
                  >
                    <span className="dex-number">
                      #{String(id).padStart(3, "0")}
                    </span>
                    <PokeImage id={id} />
                    <strong>{nameOf(id)}</strong>
                    {owners.length ? (
                      <small>{owners.map((p) => p.name).join(", ")}</small>
                    ) : (
                      <small className="dex-unknown">Not caught</small>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}
        {tab === "graveyard" && (
          <section className="content-panel">
            <div className="panel-top">
              <div>
                <div className="section-kicker">FALLEN & LOST</div>
                <h2>Graveyard</h2>
                <p className="panel-description">
                  Dead Pokémon and unusable encounters, including the recorded
                  reason and responsible player.
                </p>
              </div>
              <span className="muted">
                {
                  adventure.encounters
                    .flatMap((g) => g.players)
                    .filter(
                      (p) => p.status === "dead" || p.status === "unusable",
                    ).length
                }{" "}
                entries
              </span>
            </div>
            {adventure.encounters.flatMap((g) =>
              g.players
                .filter((p) => p.status === "dead" || p.status === "unusable")
                .map((p) => ({ g, p })),
            ).length === 0 ? (
              <div className="empty-state">
                <Heart size={28} />
                <h3>No fallen Pokémon</h3>
                <p>Your graveyard is empty. Keep your team safe.</p>
              </div>
            ) : (
              <div className="graveyard-list">
                {adventure.encounters
                  .flatMap((g) =>
                    g.players
                      .filter(
                        (p) => p.status === "dead" || p.status === "unusable",
                      )
                      .map((p) => ({ g, p })),
                  )
                  .map(({ g, p }) => {
                    const owner = adventure.players.find(
                      (x) => x.id === p.playerId,
                    );
                    const responsible = adventure.players.find(
                      (x) => x.id === p.responsiblePlayerId,
                    );
                    return (
                      <div
                        className="graveyard-row"
                        key={`${g.id}-${p.playerId}`}
                      >
                        <PokeImage id={p.pokemonId} />
                        <div className="graveyard-info">
                          <strong>
                            {p.nickname || nameOf(p.pokemonId, p.pokemonLabel)}
                          </strong>
                          <small>
                            {owner?.name || "Unknown player"} · {g.area} ·{" "}
                            {p.status}
                          </small>
                          <small>
                            {p.reason ||
                              (p.status === "dead"
                                ? "Fainted with its linked group."
                                : "Encounter became unusable.")}
                          </small>
                          <small>
                            Responsible: {responsible?.name || "Not recorded"}
                          </small>
                        </div>
                        {p.status === "dead" && (
                          <button
                            className="mini-result-button"
                            onClick={() => reverseDeath(g)}
                          >
                            <Undo2 size={13} /> Reverse
                          </button>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}
          </section>
        )}
        {tab === "log" && (
          <section className="content-panel">
            <div className="panel-top">
              <div>
                <div className="section-kicker">EVERYTHING THAT HAPPENED</div>
                <h2>Adventure log</h2>
              </div>
              <span className="muted">{adventure.log.length} events</span>
            </div>
            <div className="full-log">
              {adventure.log.map((l) => (
                <div className="full-log-row" key={l.id}>
                  <span className={`log-dot ${l.kind}`} />
                  <div>
                    <p>{l.text}</p>
                    <small>{new Date(l.at).toLocaleString()}</small>
                  </div>
                </div>
              ))}
              {!adventure.log.length && (
                <div className="empty-state">No activity yet.</div>
              )}
            </div>
          </section>
        )}
        {deathTarget && (
          <div className="modal-backdrop" role="presentation">
            <section
              className="death-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="death-title"
            >
              <button
                className="modal-close icon-btn"
                onClick={() => setDeathTarget(null)}
              >
                <X size={16} />
              </button>
              <div className="section-kicker">LINKED DEATH</div>
              <h2 id="death-title">Who caused the faint?</h2>
              <p>
                All Pokémon in this encounter group will be marked dead. Record
                who was responsible and why.
              </p>
              <label>
                Responsible player
                <select
                  value={deathTarget.killerId}
                  onChange={(e) =>
                    setDeathTarget({ ...deathTarget, killerId: e.target.value })
                  }
                >
                  {adventure.players.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Reason of death
                <textarea
                  rows={3}
                  value={deathTarget.reason}
                  onChange={(e) =>
                    setDeathTarget({ ...deathTarget, reason: e.target.value })
                  }
                  placeholder="e.g. Critical hit from a wild Pokémon"
                />
              </label>
              <div className="modal-actions">
                <button
                  className="text-button"
                  onClick={() => setDeathTarget(null)}
                >
                  Cancel
                </button>
                <button className="primary-button" onClick={confirmDeath}>
                  <Skull size={15} /> Confirm linked death
                </button>
              </div>
            </section>
          </div>
        )}
        <footer className="app-footer">
          <span>
            SOUL LINK <b>✦</b> PALDEA REGION
          </span>
          <span>Adventure ID: {adventure.id}</span>
        </footer>
      </div>
    </main>
  );
}
