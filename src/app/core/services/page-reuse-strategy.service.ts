import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, BaseRouteReuseStrategy } from '@angular/router';

/**
 * Builds a page anew when the address names something else, such as another character. By default the
 * router keeps the page then, and it would go on showing, and saving, what it was opened for.
 *
 * The page stays when only the query changes, or when the address gains an id it did not have: a new
 * encounter keeps its form when its first save gives it an address of its own.
 */
@Injectable({ providedIn: 'root' })
export class PageReuseStrategy extends BaseRouteReuseStrategy {
  override shouldReuseRoute(future: ActivatedRouteSnapshot, current: ActivatedRouteSnapshot): boolean {
    return super.shouldReuseRoute(future, current)
      && Object.entries(current.params).every(([name, value]) => future.params[name] === value);
  }
}
