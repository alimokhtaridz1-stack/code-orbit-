// Whether any teacher editor has unsaved changes, so Sign out can ask first. App keeps the
// flags (the question editors already track their own dirty state there); the Create link form
// and the course form report theirs here by name.
import { createContext } from 'preact';
import { useContext, useEffect } from 'preact/hooks';

export type DirtyStore = {
  /** True while any editor has unsaved changes. */
  anyDirty: boolean;
  /** Reports one editor's state; reporting false (or leaving the page) clears it. */
  setDirty: (id: string, dirty: boolean) => void;
};

export const DirtyContext = createContext<DirtyStore>({ anyDirty: false, setDirty: () => undefined });
export const useDirty = (): DirtyStore => useContext(DirtyContext);

/** Reports `dirty` under `id` while the component is shown, and clears it when it goes away. */
export function useReportDirty(id: string, dirty: boolean): void {
  const { setDirty } = useDirty();
  useEffect(() => {
    setDirty(id, dirty);
  }, [id, dirty, setDirty]);
  useEffect(() => () => setDirty(id, false), [id, setDirty]);
}
