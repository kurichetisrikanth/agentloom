import { Search } from 'lucide-react';
import { Panel } from '../shell/Panel';

export function Library() {
  return (
    <Panel name="library" title="Library">
      <label className="flex h-9 items-center gap-2 rounded-xl bg-raised px-3 text-muted focus-within:outline-2 focus-within:outline-accent">
        <Search size={15} aria-hidden />
        <input
          type="search"
          aria-label="Search library"
          placeholder="Search"
          className="w-full bg-transparent text-text outline-none placeholder:text-muted"
        />
      </label>
      <p className="mt-4 text-muted">
        Nothing here yet. Agents, instructions and skills you create will be listed here to reuse.
      </p>
    </Panel>
  );
}
