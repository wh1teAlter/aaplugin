# @aaplugin/platform-pi

Pi Platform package for `aaplugin`.

```bash
pnpm add -D @aaplugin/kit @aaplugin/platform-pi
```

```ts
import { defineConfig } from '@aaplugin/kit';
import pi from '@aaplugin/platform-pi';

export default defineConfig({
  name: 'my-plugin',
  version: '1.0.0',
  description: 'Reusable AI workflows.',
  platforms: [pi()],
});
```

The package also exports the named `pi` factory, its option types, `PLATFORM_ID`, and `PLATFORM_API_VERSION`.

Pi does not currently expose a Platform Component Contribution payload. A non-empty private component contribution fails during Package finalization rather than becoming a guidance Skill.

## License

MIT
