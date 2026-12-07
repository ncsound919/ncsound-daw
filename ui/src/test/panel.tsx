// Shared harness for panel tests. Not part of the shipped app and excluded
// from coverage (src/test/**).
//
// Console panels address controls by stable keys; `previewBinding` maps every
// schema key onto itself and seeds each value, so rendering a panel through
// this helper exercises the full faceplate rather than the unmapped subset a
// host happens to expose.
import { render } from "@testing-library/react";
import { createMemoryStore, type ParamStore } from "../console-ui/store";
import { previewBinding, type PanelProps, type Schema } from "../console-ui/panels/controls";

export interface PanelHarness {
  store: ParamStore & { log: string[] };
  map: Record<string, string>;
}

export function panelHarness(
  schema: Schema,
  overrides: Record<string, number> = {},
  actions: string[] = [],
): PanelHarness {
  const { map, values } = previewBinding(schema, overrides);
  const store = createMemoryStore(values, actions);
  return { store, map };
}

/** Render a panel with every control bound. Extra props are passed through. */
export function renderPanel<P extends Partial<PanelProps>>(
  Panel: React.ComponentType<P>,
  schema: Schema,
  options: {
    overrides?: Record<string, number>;
    actions?: string[];
    props?: Record<string, unknown>;
  } = {},
) {
  const { store, map } = panelHarness(schema, options.overrides, options.actions);
  const props = {
    store,
    map,
    ...(options.props ?? {}),
  } as unknown as P;
  const view = render(<Panel {...props} />);
  return { ...view, store, map };
}

/** jsdom has no layout: give every element a real rect so pointer maths works. */
export function mockLayout(width = 800, height = 400) {
  return {
    x: 0,
    y: 0,
    width,
    height,
    top: 0,
    left: 0,
    right: width,
    bottom: height,
    toJSON: () => ({}),
  } as DOMRect;
}

/** A frame reader for panels whose display is optional. */
export const emptyFrame = () => undefined;
