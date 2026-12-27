import { useUi } from '@/state/ui';
import { hueOf, type ItemKind, items } from '../items';
import { Panel } from '../shell/Panel';

export function Inspector() {
  const picked = useUi((s) => s.picked) as ItemKind | null;
  const item = picked && items[picked];
  if (!item) {
    return (
      <Panel name="inspector" title="Inspector">
        <p className="text-muted">Choose an item in the dock to see what it does.</p>
      </Panel>
    );
  }
  const Icon = item.icon;
  return (
    <Panel name="inspector" title={item.label}>
      <Icon size={28} aria-hidden style={{ color: hueOf(picked) }} />
      <p className="mt-3">{item.about}</p>
      <p className="mt-2 text-muted">{item.use}</p>
      <p className="mt-4 rounded-xl bg-raised p-3 text-[13px] text-muted">
        This is a preview of the app. Items cannot be added to the canvas yet.
      </p>
    </Panel>
  );
}
