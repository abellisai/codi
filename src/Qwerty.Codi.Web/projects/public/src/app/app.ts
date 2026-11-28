import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="brand-header">
      <img class="brand-logo" src="brand/codi-logo.svg" alt="Codì" width="728" height="232" />
    </header>
    <router-outlet />
  `,
  styles: `
    .brand-header {
      display: flex;
      align-items: center;
      padding: 0.65rem 1.25rem 0;
    }

    .brand-logo {
      display: block;
      width: clamp(6.5rem, 12vw, 8.5rem);
      max-width: 100%;
      height: auto;
    }
  `,
})
export class App {}
