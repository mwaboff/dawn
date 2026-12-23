import { Injectable } from '@angular/core';
import { EMPTY } from 'rxjs';

import { SaveQueue } from '../../utils/save-queue';

/**
 * The one queue for everything a GM changes in a fight. It outlives the fight's view, so a fight that
 * is left and opened again loads after the saves that were still waiting.
 */
@Injectable({ providedIn: 'root' })
export class FightSaves extends SaveQueue {
  constructor() {
    // Nothing to do here after a missing answer: `FightState` loads the fight again itself.
    super(() => EMPTY);
  }
}
