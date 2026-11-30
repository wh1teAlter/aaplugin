import { defineConfig } from '@aaplugin/kit';
import hooks from '@aaplugin/extension-hooks';
import mcp from '@aaplugin/extension-mcp';
import antigravity from '@aaplugin/platform-antigravity';
import claudeCode from '@aaplugin/platform-claude-code';
import codex from '@aaplugin/platform-codex';
import cursor from '@aaplugin/platform-cursor';
import openCode from '@aaplugin/platform-opencode';
import pi from '@aaplugin/platform-pi';

/** 覆盖全部官方集成能力的 AAPlugin 模板配置。 */
export default defineConfig({
  name: 'aaplugin-playground',
  version: '0.1.0',
  description: 'Complete AAPlugin capability template for integration exercises.',
  displayName: 'AAPlugin Capability Playground',
  author: {
    name: 'wh1teAlter',
    url: 'https://github.com/wh1teAlter',
  },
  homepage: 'https://github.com/wh1teAlter/aaplugin',
  repository: 'https://github.com/wh1teAlter/aaplugin',
  license: 'MIT',
  keywords: ['aaplugin', 'plugin-template', 'agent-skills', 'mcp'],
  platforms: [
    claudeCode({
      defaultEnabled: false,
      marketplace: {
        name: 'aaplugin-capability-playground-marketplace',
        owner: { name: 'wh1teAlter', url: 'https://github.com/wh1teAlter' },
        category: 'Developer Tools',
        tags: ['aaplugin', 'plugin-template'],
      },
    }),
    codex({
      interface: {
        shortDescription: 'Explore a complete AAPlugin authoring template.',
        longDescription: 'A repository-local template that exercises canonical resources, Hooks, MCP, Public files, and all six official Platform deliveries.',
        developerName: 'wh1teAlter',
        category: 'Developer Tools',
        capabilities: ['Command workflows', 'Lifecycle hooks', 'MCP tools'],
        websiteURL: 'https://github.com/wh1teAlter/aaplugin',
        defaultPrompt: [
          'Initialize the AAPlugin capability template for this repository.',
          'Review the generated Platform outputs for this template.',
        ],
        brandColor: '#FACC15',
        composerIcon: './assets/aaplugin.svg',
        logo: './assets/aaplugin.svg',
        logoDark: './assets/aaplugin.svg',
      },
      marketplace: {
        name: 'aaplugin-capability-playground-marketplace',
        displayName: 'AAPlugin Capability Playground Marketplace',
        category: 'Developer Tools',
        policy: { installation: 'AVAILABLE' },
      },
    }),
    cursor({
      publisher: 'wh1teAlter',
      logo: './assets/aaplugin.svg',
      category: 'Developer Tools',
      tags: ['aaplugin', 'plugin-template'],
      minClientVersions: { cursor: '1.0.0' },
    }),
    antigravity({
      logo: 'assets/aaplugin.svg',
      suggestedPrompts: [
        'Initialize the AAPlugin capability template for this repository.',
        'Review the generated Platform outputs for this template.',
      ],
    }),
    openCode({ workspace: { schema: true } }),
    pi({
      package: {
        image: './assets/aaplugin.svg',
        video: 'https://example.com/aaplugin-playground.mp4',
      },
    }),
  ],
  runtime: {
    entries: {
      playground: { entry: 'main.ts' },
    },
  },
  extensions: [hooks(), mcp()],
  build: { strict: false },
});
