import type { RinkConfig } from '../config/rink';
import type { Bounds } from './camera';

/**
 * Household scenery shown around the rink, in world units.
 * The camera may show this much beyond the boards but no further.
 */
export const VIEW_MARGIN = { x: 360, y: 90 };

/** World-space area the camera is allowed to show. */
export function cameraBounds(rink: RinkConfig): Bounds {
  return {
    minX: -rink.width / 2 - VIEW_MARGIN.x,
    maxX: rink.width / 2 + VIEW_MARGIN.x,
    minY: -rink.height / 2 - VIEW_MARGIN.y,
    maxY: rink.height / 2 + VIEW_MARGIN.y,
  };
}
