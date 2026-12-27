import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { JournalText } from './journal-text';

const PICTURES = 'http://localhost:8080/api/dh/campaigns/7/journal/pictures';

describe('JournalText', () => {
  let fixture: ComponentFixture<JournalText>;
  let host: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [JournalText],
      providers: [provideHttpClient()],
    }).compileComponents();

    fixture = TestBed.createComponent(JournalText);
    fixture.componentRef.setInput('campaignId', 7);
    host = fixture.nativeElement;
  });

  function draw(text: string, pages: { id: string }[] = []): HTMLElement {
    fixture.componentRef.setInput('text', text);
    fixture.componentRef.setInput('pages', pages);
    fixture.detectChanges();
    return host;
  }

  const all = (selector: string) => Array.from(host.querySelectorAll(selector));

  describe('typed HTML', () => {
    it.each([
      '<script>alert(1)</script>',
      '<img src="https://evil.example/x.png" onerror="alert(1)">',
      '<iframe src="https://evil.example"></iframe>',
      '<a href="javascript:alert(1)">click</a>',
      '<!-- a comment -->',
      '<svg onload="alert(1)">',
    ])('is shown as typed: %s', typed => {
      draw(typed);

      expect(host.textContent).toContain(typed);
      expect(all('script, img, iframe, a, svg')).toHaveLength(0);
    });

    it('is shown as typed in the middle of a sentence', () => {
      draw('A <b onclick="x()">bold</b> word');

      expect(host.textContent).toBe('A <b onclick="x()">bold</b> word');
      expect(all('b')).toHaveLength(0);
    });

    it('keeps the line breaks of a block of HTML', () => {
      draw('<div>\nsecond line\n</div>');

      expect(host.querySelector('.typed')?.textContent).toBe('<div>\nsecond line\n</div>');
    });

    it.each(['&lt;b&gt;', '&amp;'])('leaves %s as typed', typed => {
      draw(typed);

      expect(host.textContent).toBe(typed);
    });

    it('makes only a character of a numbered character reference', () => {
      draw('&#60;img src=x onerror=alert(1)&#62;');

      expect(host.textContent).toBe('<img src=x onerror=alert(1)>');
      expect(all('img')).toHaveLength(0);
    });
  });

  describe('pictures', () => {
    it.each([
      '![words](https://evil.example/x.png)',
      '![words](http://evil.example/x.png)',
      '![words](//evil.example/x.png)',
      '![words](/api/auth/logout)',
      '![words](data:image/png;base64,AAAA)',
      '![words](javascript:alert(1))',
      '![words](PICTURE:abc)',
      '![words](picture:../../auth/logout)',
      '![words](picture:abc?size=small)',
      '![words](picture:abc%2F..)',
      '![words][1]\n\n[1]: https://evil.example/x.png',
    ])('loads nothing for %s', text => {
      draw(text);

      expect(all('img')).toHaveLength(0);
      expect(host.textContent?.trim()).toBe('words');
    });

    it('shows nothing for a foreign picture without words', () => {
      draw('![](https://evil.example/x.png)');

      expect(host.textContent?.trim()).toBe('');
    });

    it('loads a picture of the campaign from the Journal', () => {
      draw('![The harbor](picture:p4k2)');

      const image = host.querySelector('img');
      expect(image?.getAttribute('src')).toBe(`${PICTURES}/p4k2`);
      expect(image?.alt).toBe('The harbor');
      expect(host.querySelector('figcaption')?.textContent).toBe('The harbor');
    });

    it('keeps a picture among words in its line, without a caption', () => {
      draw('See ![the seal](picture:p4k2) here');

      expect(host.querySelector('p img')).not.toBeNull();
      expect(host.querySelector('figure')).toBeNull();
    });

    it('has the place in the shape of the picture before it is there', () => {
      fixture.componentRef.setInput('pictures', [{ id: 'aa', width: 1000, height: 2000 }]);
      draw('![one](picture:aa)\n\n![two](picture:bb)\n\nSee ![three](picture:aa) here');

      const shapes = all('app-journal-picture').map(place => (place as HTMLElement).style.getPropertyValue('--shape'));
      expect(shapes).toEqual(['0.5', '1.5', '0.5']);
    });

    it('gives two pictures on two lines a figure each', () => {
      draw('![one](picture:aa)\n![two](picture:bb)');

      expect(all('figure')).toHaveLength(2);
      expect(host.querySelector('p')).toBeNull();
    });
  });

  describe('links', () => {
    it.each([
      '[words](javascript:alert(1))',
      '[words](JavaScript:alert(1))',
      '[words](javascript&#58;alert(1))',
      '[words](<javascript:alert(1)>)',
      '[words](data:text/html,<b>x</b>)',
      '[words](vbscript:msgbox)',
      '[words](http://evil.example)',
      '[words](//evil.example)',
      '[words](/admin)',
      '[words](mailto:someone@example.test)',
      '[words](file:///etc/hosts)',
      '[words](picture:p4k2)',
      '[words](talespire)',
      '[words][1]\n\n[1]: javascript:alert(1)',
    ])('is only its words: %s', text => {
      draw(text);

      expect(all('a, button')).toHaveLength(0);
      expect(host.textContent?.trim()).toBe('words');
    });

    it.each(['<javascript:alert(1)>', 'www.example.test', 'someone@example.test', 'http://example.test'])(
      'makes no link of %s',
      text => {
        draw(text);

        expect(all('a')).toHaveLength(0);
        expect(host.textContent?.trim()).toBe(text.replace(/[<>]/g, ''));
      },
    );

    it.each([
      ['[words](https://example.test/a?b=1)', 'https://example.test/a?b=1'],
      ['[words](talespire://goto/ABc12)', 'talespire://goto/ABc12'],
      ['[words][1]\n\n[1]: https://example.test/', 'https://example.test/'],
    ])('opens %s in a new tab that learns nothing of this one', (text, address) => {
      draw(text);

      const link = host.querySelector('a');
      expect(link?.getAttribute('href')).toBe(address);
      expect(link?.target).toBe('_blank');
      expect(link?.rel).toBe('noopener noreferrer');
      expect(link?.textContent).toBe('words');
    });

    it('makes a link of a bare https address', () => {
      draw('At https://example.test/map tonight');

      expect(host.querySelector('a')?.getAttribute('href')).toBe('https://example.test/map');
    });
  });

  describe('links to pages', () => {
    it('opens a page the reader has', () => {
      const opened: string[] = [];
      fixture.componentInstance.openPage.subscribe(id => opened.push(id));
      draw('Ask [**Silas**](page:k3x9) about it', [{ id: 'k3x9' }]);

      const button = host.querySelector('button')!;
      button.click();

      expect(button.type).toBe('button');
      expect(button.querySelector('strong')?.textContent).toBe('Silas');
      expect(opened).toEqual(['k3x9']);
    });

    it('is only its words for a page the reader does not have', () => {
      draw('Ask [Silas](page:k3x9) about it', [{ id: 'other' }]);

      expect(host.querySelector('button')).toBeNull();
      expect(host.textContent?.trim()).toBe('Ask Silas about it');
      expect(host.innerHTML).not.toContain('k3x9');
    });

    it('becomes a button once the page is in the reader list', () => {
      draw('[Silas](page:k3x9)');

      draw('[Silas](page:k3x9)', [{ id: 'k3x9' }]);

      expect(host.querySelector('button')?.textContent).toBe('Silas');
    });
  });

  describe('what is drawn', () => {
    it('keeps headings below those of the page', () => {
      draw('# one\n## two\n### three\n###### six');

      expect(all('h1, h2')).toHaveLength(0);
      expect(all('h3, h4, h5, h6').map(heading => heading.tagName)).toEqual(['H3', 'H4', 'H5', 'H6']);
    });

    it('draws paragraphs, marks and single line breaks', () => {
      draw('**bold** *slanted* ~~gone~~ `code`\nnext line\n\nsecond');

      expect(all('p')).toHaveLength(2);
      expect(host.querySelector('strong')?.textContent).toBe('bold');
      expect(host.querySelector('em')?.textContent).toBe('slanted');
      expect(host.querySelector('del')?.textContent).toBe('gone');
      expect(host.querySelector('p code')?.textContent).toBe('code');
      expect(all('br')).toHaveLength(1);
      expect(host.querySelector('p')?.textContent).toBe('bold slanted gone codenext line');
    });

    it('draws lists, numbered from where they start', () => {
      draw('- a\n  - b\n\n3. c\n4. d');

      expect(all('ul > li > ul > li')).toHaveLength(1);
      expect(host.querySelector('ol')?.getAttribute('start')).toBe('3');
      expect(all('ol > li').map(item => item.textContent?.trim())).toEqual(['c', 'd']);
    });

    it('shows check marks that cannot be clicked', () => {
      draw('- [ ] open\n- [x] closed\n- plain');

      expect(all('.box').map(box => box.getAttribute('aria-label'))).toEqual(['Not done', 'Done']);
      expect(all('input, button')).toHaveLength(0);
      expect(all('li')).toHaveLength(3);
    });

    it('draws a quote, a rule and a block of code as typed', () => {
      draw('> said\n\n---\n\n```\n<b> **x**\n  indented\n```');

      expect(host.querySelector('blockquote p')?.textContent).toBe('said');
      expect(host.querySelector('hr')).not.toBeNull();
      expect(host.querySelector('pre code')?.textContent).toBe('<b> **x**\n  indented');
    });

    it('draws a table with its alignment', () => {
      draw('| Who | Where |\n|:--|--:|\n| Maren | [Inn](page:k3x9) |', [{ id: 'k3x9' }]);

      expect(all('th').map(cell => cell.textContent)).toEqual(['Who', 'Where']);
      expect((all('td')[1] as HTMLElement).style.textAlign).toBe('right');
      expect(host.querySelector('td button')?.textContent).toBe('Inn');
    });

    it('draws nothing for an empty text', () => {
      draw('');

      expect(host.textContent).toBe('');
      expect(host.children).toHaveLength(0);
    });
  });

  describe('very deep text', () => {
    it.each([30, 20000])('is shown as typed below twenty of its %i levels', levels => {
      draw(`${'>'.repeat(levels)} bottom`);

      expect(all('blockquote').length).toBeLessThanOrEqual(20);
      expect(host.textContent).toContain('>>>');
      expect(host.textContent).toContain('bottom');
    });
  });

  // Each of these keeps the reading busy for seconds, or ends it, without the limits.
  describe('text that is costly to read', () => {
    const LONGEST = 50_000;
    const fill = (unit: string) => unit.repeat(Math.ceil(LONGEST / unit.length)).slice(0, LONGEST);

    function drawQuickly(text: string): void {
      const start = performance.now();
      draw(text);
      expect(performance.now() - start).toBeLessThan(3000);
    }

    it.each([
      ['marks that never close', fill('*a&')],
      ['strikethrough marks that never close', fill('~a&')],
      ['many levels of a list with a long last item', `${'- '.repeat(300)}a\n${fill('b\n')}`.slice(0, LONGEST)],
      ['a wide table with many short rows', `${'|a'.repeat(3000)}|\n${'|-'.repeat(3000)}|\n${fill('x\n')}`.slice(0, LONGEST)],
    ])('is drawn quickly: %s', (_, text) => drawQuickly(text));

    it('shows a paragraph with very many marks as typed, line by line, and the rest as ever', () => {
      const crowded = `${'**b** '.repeat(200)}\nnext`;

      draw(`${crowded}\n\n**after**`);

      expect(host.querySelector('p')?.textContent).toBe(crowded.replace('\n', ''));
      expect(all('p br')).toHaveLength(1);
      expect(all('strong').map(mark => mark.textContent)).toEqual(['after']);
    });

    it('keeps a long paragraph of ordinary writing formatted', () => {
      const sentence = 'The **old** bridge is closed to carts until the [new one](https://example.test) opens again. ';

      drawQuickly(sentence.repeat(110));

      expect(all('strong')).toHaveLength(110);
      expect(all('a')).toHaveLength(110);
    });

    it('shows a table with very many cells as typed', () => {
      const table = `${'|a'.repeat(100)}|\n${'|-'.repeat(100)}|\n${'x\n'.repeat(60)}`;

      draw(table);

      expect(host.querySelector('table')).toBeNull();
      expect(host.querySelector('.typed')?.textContent).toBe(table.trimEnd());
    });
  });
});
