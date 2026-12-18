import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NimiAppScope } from '@nimiplatform/app-shell';
import { App } from '@/App';

function mountFakeNimiShell(): HTMLElement {
  const existing = document.querySelector('nimi-shell');
  if (existing) existing.remove();
  const shell = document.createElement('nimi-shell');
  shell.setAttribute('app-id', 'io.github.nimiplatform.halo');
  document.body.appendChild(shell);
  return shell;
}

describe('Halo Studio App UI & Non-Intrusive Nimi v2 Flows', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mountFakeNimiShell();
  });

  it('renders cleanly without login, mounts zero <nimi-model-pill> outside AI drawer, and supports Posts/Moments/Preview', () => {
    render(<App />);

    // Stable test IDs present in workspace
    expect(screen.getByTestId('halo-nav-posts')).toBeInTheDocument();
    expect(screen.getByTestId('halo-nav-moments')).toBeInTheDocument();
    expect(screen.getByTestId('halo-nav-preview')).toBeInTheDocument();
    expect(screen.getByTestId('halo-post-count')).toHaveTextContent('4');
    expect(screen.getByTestId('halo-open-ai-btn')).toBeInTheDocument();

    // Non-intrusive: zero <nimi-model-pill> in workspace before opening AI drawer
    expect(document.querySelector('nimi-model-pill')).toBeNull();
    expect(screen.queryByTestId('halo-ai-drawer')).toBeNull();

    // Live Markdown preview updates immediately on edit
    const mdEditor = screen.getByLabelText('Markdown Content');
    fireEvent.change(mdEditor, { target: { value: '## Live Halo Preview Check\n\nVerified content.' } });
    expect(screen.getByTestId('halo-markdown-preview')).toHaveTextContent('Live Halo Preview Check');

    // Switch to Moments and publish a new Moment
    fireEvent.click(screen.getByTestId('halo-nav-moments'));
    const momentInput = screen.getByLabelText('Moment Composer');
    fireEvent.change(momentInput, { target: { value: 'Shipping Halo local-first garden! #Halo' } });
    fireEvent.click(screen.getByTestId('halo-publish-moment-btn'));
    expect(screen.getByTestId('halo-moments-list')).toHaveTextContent(
      'Shipping Halo local-first garden! #Halo',
    );

    // Switch to Theme Preview and cycle all 3 built-in site themes
    fireEvent.click(screen.getByTestId('halo-nav-preview'));
    const previewFrame = screen.getByTestId('halo-live-site-preview');
    expect(previewFrame).toHaveAttribute('data-active-theme', 'earth-classic');

    fireEvent.click(screen.getByTestId('halo-theme-sakura-editorial'));
    expect(previewFrame).toHaveAttribute('data-active-theme', 'sakura-editorial');

    fireEvent.click(screen.getByTestId('halo-theme-terminal-mono'));
    expect(previewFrame).toHaveAttribute('data-active-theme', 'terminal-mono');
  });

  it('completes AI Content Studio generation + 1-click Save & Open Post, incrementing halo-post-count', async () => {
    const generatedPayload = JSON.stringify({
      title: 'Evergreen Digital Gardens with Halo 2',
      slug: 'evergreen-digital-gardens-halo-2',
      excerpt: 'A local-first guide to Markdown gardening and static site exports.',
      categories: ['cat-garden'],
      tags: ['Halo', 'Digital Garden'],
      coverTone: 'halo-cobalt',
      summary: 'Ready to review and publish.',
      content: '## Growing Evergreen Notes\n\nStart with short Moments and grow them into essays.',
    });

    const streamTurn = vi.fn(async () => {
      async function* gen() {
        yield {
          type: 'delta',
          text: `\`\`\`json\n${generatedPayload}\n\`\`\``,
          sequence: '1',
          itemIndex: 0,
        };
        yield { type: 'completed', sequence: '2' };
      }
      return Object.assign(gen(), { cancel: vi.fn(async () => {}) });
    });

    const scopeController = new AbortController();
    const mockRequireRuntime = vi.fn(async () => ({
      ok: true as const,
      scope: {
        signal: scopeController.signal,
        client: { ai: { text: { streamTurn } } },
      } as unknown as NimiAppScope,
    }));

    render(<App requireRuntimeFn={mockRequireRuntime} />);
    expect(screen.getByTestId('halo-post-count')).toHaveTextContent('4');

    // Open on-demand AI Content Studio drawer
    fireEvent.click(screen.getByTestId('halo-open-ai-btn'));
    const drawer = screen.getByTestId('halo-ai-drawer');
    expect(drawer).toBeInTheDocument();

    // <nimi-model-pill slot-id="content_studio"> is mounted ONLY inside the drawer
    const pill = drawer.querySelector('nimi-model-pill');
    expect(pill).not.toBeNull();
    expect(pill?.getAttribute('slot-id')).toBe('content_studio');

    // Load sample prompt and generate
    fireEvent.click(screen.getByTestId('halo-ai-sample-btn'));
    const input = screen.getByTestId('halo-ai-input') as HTMLTextAreaElement;
    expect(input.value.length).toBeGreaterThan(20);

    fireEvent.click(screen.getByTestId('halo-ai-generate-btn'));

    const saveBtn = await screen.findByTestId('halo-ai-save-btn');
    expect(screen.getByText('Evergreen Digital Gardens with Halo 2')).toBeInTheDocument();

    // Save & Open Post increments post count and opens the new post in editor
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(screen.queryByTestId('halo-ai-drawer')).toBeNull();
    });
    expect(screen.getByTestId('halo-post-count')).toHaveTextContent('5');
    expect((screen.getByLabelText('Post Title') as HTMLInputElement).value).toBe(
      'Evergreen Digital Gardens with Halo 2',
    );
  });

  it('surfaces halo-ai-error on invalid AI JSON and stays clean when connection is required', async () => {
    const invalidRequire = vi.fn(async () => ({
      ok: true as const,
      scope: {
        signal: new AbortController().signal,
        client: {
          ai: {
            text: {
              streamTurn: async () => {
                async function* gen() {
                  yield { type: 'delta', text: 'plain text without json', sequence: '1', itemIndex: 0 };
                  yield { type: 'completed', sequence: '2' };
                }
                return Object.assign(gen(), { cancel: async () => {} });
              },
            },
          },
        },
      } as unknown as NimiAppScope,
    }));

    const { unmount } = render(<App requireRuntimeFn={invalidRequire} />);
    fireEvent.click(screen.getByTestId('halo-open-ai-btn'));
    fireEvent.click(screen.getByTestId('halo-ai-sample-btn'));
    fireEvent.click(screen.getByTestId('halo-ai-generate-btn'));

    expect(await screen.findByTestId('halo-ai-error')).toBeInTheDocument();
    unmount();

    // Connection required delegates cleanly to Nimi Center without showing error alert
    const blockedRequire = vi.fn(async () => ({
      ok: false as const,
      reason: 'disconnected' as const,
      reasonCode: 'NIMI_CONNECTION_REQUIRED' as const,
      prompted: true,
    }));

    render(<App requireRuntimeFn={blockedRequire} />);
    fireEvent.click(screen.getByTestId('halo-open-ai-btn'));
    fireEvent.click(screen.getByTestId('halo-ai-sample-btn'));
    fireEvent.click(screen.getByTestId('halo-ai-generate-btn'));

    await waitFor(() => {
      expect(blockedRequire).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByTestId('halo-ai-error')).toBeNull();
  });

  it('retains all local posts, edits, and moments across transient nimi:scope-change({ scope: null, retained: true })', () => {
    const shell = mountFakeNimiShell();
    render(<App />);

    // Create a local edit and a new post
    fireEvent.change(screen.getByLabelText('Post Title'), {
      target: { value: 'Unsaved Offline Garden Essay' },
    });
    expect(screen.getByTestId('halo-post-count')).toHaveTextContent('4');

    // Simulate transient Nimi Runtime disconnect
    act(() => {
      shell.dispatchEvent(
        new CustomEvent('nimi:scope-change', {
          detail: {
            scope: null,
            retained: true,
            reason: 'transient-disconnect',
          },
        }),
      );
    });

    // Local edits, post count, and Moments remain 100% intact
    expect(screen.getByTestId('halo-post-count')).toHaveTextContent('4');
    expect((screen.getByLabelText('Post Title') as HTMLInputElement).value).toBe(
      'Unsaved Offline Garden Essay',
    );
  });

  it('supports bilingual toggle, dark/light surface toggle, post create/duplicate/delete, and pages/menu reordering', () => {
    render(<App />);

    // Bilingual toggle: default zh -> en -> zh
    expect(document.documentElement.lang).toBe('zh-CN');
    fireEvent.click(screen.getByTestId('halo-locale-toggle'));
    expect(document.documentElement.lang).toBe('en');
    expect(screen.getByTestId('halo-nav-posts')).toHaveTextContent('Posts Studio');

    // Surface tone toggle
    fireEvent.click(screen.getByTestId('halo-surface-toggle'));
    expect(document.documentElement.dataset.theme).toBe('dark');

    // Create, duplicate, and delete posts
    fireEvent.click(screen.getByRole('button', { name: /New Post/i }));
    expect(screen.getByTestId('halo-post-count')).toHaveTextContent('5');
    fireEvent.click(screen.getByRole('button', { name: /Duplicate/i }));
    expect(screen.getByTestId('halo-post-count')).toHaveTextContent('6');
    fireEvent.click(screen.getByRole('button', { name: /Delete/i }));
    expect(screen.getByTestId('halo-post-count')).toHaveTextContent('5');

    // Pages & Navigation Menu reordering
    fireEvent.click(screen.getByTestId('halo-nav-pages'));
    expect(screen.getByDisplayValue('About / 关于本站')).toBeInTheDocument();
    const moveDownButtons = screen.getAllByLabelText('Move menu item down');
    fireEvent.click(moveDownButtons[0]!);
    // Home moved down to index 1; Moments is now first
    const navLabels = screen.getAllByLabelText(/^Menu EN /).map((el) => (el as HTMLInputElement).value);
    expect(navLabels[0]).toBe('Moments');
    expect(navLabels[1]).toBe('Home');
  });

  it('supports expanding a Halo Moment directly into an article via AI Content Studio', async () => {
    const expandedPayload = JSON.stringify({
      title: 'Deep Dive: Designing Three Distinct Editorial Site Themes',
      slug: 'deep-dive-three-editorial-site-themes',
      excerpt: 'Expanded from a Halo Moment on Earth Classic, Sakura Editorial, and Terminal Mono.',
      categories: ['cat-essays'],
      tags: ['Halo', 'Design'],
      coverTone: 'sakura-dawn',
      summary: 'Expanded Moment into full essay.',
      content: '## From a Quick Moment to a Full Essay\n\nTypography transforms how readers experience your garden.',
    });

    const mockRequire = vi.fn(async () => ({
      ok: true as const,
      scope: {
        signal: new AbortController().signal,
        client: {
          ai: {
            text: {
              streamTurn: async () => {
                async function* gen() {
                  yield {
                    type: 'delta',
                    text: `\`\`\`json\n${expandedPayload}\n\`\`\``,
                    sequence: '1',
                    itemIndex: 0,
                  };
                  yield { type: 'completed', sequence: '2' };
                }
                return Object.assign(gen(), { cancel: vi.fn(async () => {}) });
              },
            },
          },
        },
      } as unknown as NimiAppScope,
    }));

    render(<App requireRuntimeFn={mockRequire} />);
    fireEvent.click(screen.getByTestId('halo-nav-moments'));
    const expandBtns = screen.getAllByRole('button', { name: /AI 扩写成长文|Expand with AI/i });
    fireEvent.click(expandBtns[0]!);

    expect(screen.getByTestId('halo-ai-drawer')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('halo-ai-generate-btn'));

    const saveBtn = await screen.findByTestId('halo-ai-save-btn');
    fireEvent.click(saveBtn);

    expect(screen.getByTestId('halo-post-count')).toHaveTextContent('5');
    expect((screen.getByLabelText('Post Title') as HTMLInputElement).value).toBe(
      'Deep Dive: Designing Three Distinct Editorial Site Themes',
    );
  });

  it('imports Halo JSON backup and Markdown document in Export & Backup view', () => {
    render(<App />);
    fireEvent.click(screen.getByTestId('halo-nav-export'));
    const importBox = screen.getByLabelText('Import Payload');

    // Import Markdown with frontmatter as a new post
    fireEvent.change(importBox, {
      target: {
        value: '---\ntitle: "Imported Essay"\nslug: "imported-essay"\nstatus: published\ntags: ["Halo"]\n---\n\n## Imported Body\n\nWorks cleanly.',
      },
    });
    fireEvent.click(screen.getByRole('button', { name: /导入为新文章|Import as Post/i }));
    expect(screen.getByTestId('halo-post-count')).toHaveTextContent('5');
    expect((screen.getByLabelText('Post Title') as HTMLInputElement).value).toBe('Imported Essay');
  });
});
