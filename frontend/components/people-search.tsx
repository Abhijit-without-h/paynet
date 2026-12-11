"use client";

import { useEffect, useState } from "react";
import { api, errorLine } from "@/lib/api";
import { asPeople, type VpaResolution } from "@/lib/types";

export function PeopleSearch({
  id,
  value,
  onChange,
  onPick,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onPick: (person: VpaResolution) => void;
}) {
  const [results, setResults] = useState<VpaResolution[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const handle = window.setTimeout(() => {
      const query = value.trim();
      void api<unknown>(`/api/v1/vpas/search?q=${encodeURIComponent(query)}`)
        .then((raw) => {
          if (!active) return;
          setResults(asPeople(raw));
          setError(null);
          setLoaded(true);
        })
        .catch((caught) => {
          if (!active) return;
          setResults([]);
          setError(errorLine(caught));
          setLoaded(true);
        });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(handle);
    };
  }, [value]);

  function lookup() {
    const query = value.trim().toLowerCase();
    const exact = results.find((person) => person.vpa.toLowerCase() === query);
    if (exact) {
      onPick(exact);
      setError(null);
      return;
    }
    if (results.length === 1) {
      onPick(results[0]);
      setError(null);
      return;
    }
    setError(results.length === 0 ? "No one on this practice book matches." : "Pick one of the people below.");
  }

  return (
    <div>
      <div className="flex gap-3">
        <input
          id={id}
          value={value}
          onChange={(event) => {
            setError(null);
            onChange(event.target.value);
          }}
          placeholder="Name or address"
          autoComplete="off"
          spellCheck={false}
          className="h-12 min-w-0 flex-1 rounded-[10px] border border-fog-100/10 bg-graphite-900 px-3 font-mono text-[13px] text-fog-100 outline-none focus:border-fog-200"
        />
        <button
          type="button"
          onClick={lookup}
          className="h-12 shrink-0 rounded-[10px] border border-fog-100/15 px-4 text-[13px] text-fog-100"
        >
          Look up
        </button>
      </div>
      {error ? <p className="mt-3 text-[13px] leading-5 text-fog-300">{error}</p> : null}
      {loaded && results.length > 0 ? (
        <div className="mt-3">
          <p className="text-[12px] text-fog-300">
            {value.trim() ? "Matches" : "Everyone with a practice account"}
          </p>
          <ul className="mt-2 overflow-hidden rounded-[16px] border border-fog-100/10">
            {results.map((person) => (
              <li key={person.vpa} className="border-t border-fog-100/10 first:border-t-0">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    onPick(person);
                  }}
                  className="flex min-h-12 w-full flex-col items-start gap-1 px-4 py-3 text-left hover:bg-graphite-900"
                >
                  <span className="text-[14px] text-fog-100">{person.display_name}</span>
                  <span className="font-mono text-[12px] text-fog-200">{person.vpa}</span>
                  <span className="text-[12px] text-fog-300">{person.bank_display_name}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {loaded && !error && value.trim() && results.length === 0 ? (
        <p className="mt-3 text-[13px] leading-5 text-fog-300">No one on this practice book matches.</p>
      ) : null}
    </div>
  );
}
