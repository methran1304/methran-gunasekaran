import {
  Component,
  ElementRef,
  HostListener,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ArrowLeft, LucideAngularModule } from 'lucide-angular';
import { BlogService } from '../../../services/blog-service';
import { MarkdownComponent, MarkdownService } from 'ngx-markdown';
import { ViewportScroller } from '@angular/common';
import { Parser } from 'marked';
import { ROUTE_CONSTANTS } from '../../../constants/route-contants';
import { FrontMatter } from '../../../models/blog-entry';
import { DatePipe } from '@angular/common';
import { Calendar } from 'lucide-angular';

interface ContentsItem {
  id: string;
  text: string;
}

@Component({
  selector: 'app-blog-content',
  imports: [RouterLink, LucideAngularModule, MarkdownComponent, DatePipe],
  templateUrl: './blog-content.html',
  styleUrl: './blog-content.css',
})
export class BlogContentComponent implements OnInit {
  readonly arrowIcon = ArrowLeft;
  readonly calendarIcon = Calendar;
  slug!: string;
  frontMatter!: FrontMatter | undefined;
  markdownContent!: string;
  isLocalRun: boolean = false; // enable for debugging blog md
  isLoading: boolean = true;
  // the header (front matter) and the article come from separate requests;
  // show the loader until both are back so the header never renders empty
  // and the article doesn't jump down when it arrives
  private frontMatterDone = false;
  private contentDone = false;
  readonly routeConstants = ROUTE_CONSTANTS;

  // the article's section headings, read from the rendered markdown
  private readonly article = viewChild('article', { read: ElementRef });
  readonly contents = signal<ContentsItem[]>([]);
  readonly activeHeading = signal('');

  constructor(
    private _markdownService: MarkdownService,
    private _activatedRoute: ActivatedRoute,
    private _blogService: BlogService,
    private _viewportScroller: ViewportScroller,
  ) {}

  ngOnInit(): void {
    this.getSlug();

    this._markdownService.renderer.heading = ({ tokens, depth }) => {
      const text = Parser.parseInline(tokens);
      const escapedText = text.toLowerCase().replace(/[^\w]+/g, '-');
      return (
        '<h' +
        depth +
        '>' +
        '<a name="' +
        escapedText +
        '" class="anchor" href="#' +
        escapedText +
        '">' +
        '<span class="header-link"></span>' +
        '</a>' +
        text +
        '</h' +
        depth +
        '>'
      );
    };
  }

  getSlug(): void {
    this._activatedRoute.paramMap.subscribe((params) => {
      this.slug = params.get('slug')!;
      this.frontMatterDone = false;
      this.contentDone = false;
      this.isLoading = true;
      this.contents.set([]);
      this.getBlogFrontMatter();
      this.getBlogContent();
    });
  }

  // move this logic to api - return data, content from getBlogContent - PRIORITY
  getBlogFrontMatter(): void {
    this._blogService.getFrontMatterBySlug(this.slug).subscribe({
      next: (frontmatter) => {
        this.frontMatter = frontmatter;
        this.frontMatterDone = true;
        this.updateLoading();
      },
      error: (error) => {
        console.error('error: getBlogFrontMatter', error);
        this.frontMatterDone = true;
        this.updateLoading();
      },
    });
  }

  getBlogContent(): void {
    this._blogService.getContenBySlug(this.slug).subscribe({
      next: (rawContent) => {
        const frontMatterRegex = /^---[\s\S]*?---/;
        this.markdownContent = rawContent.content
          .replace(frontMatterRegex, '')
          .trim();
        this.contentDone = true;
        this.updateLoading();
      },
      error: (err) => {
        this.markdownContent = '';
        this.contentDone = true;
        this.updateLoading();
      },
    });
  }

  private updateLoading(): void {
    this.isLoading = !(this.frontMatterDone && this.contentDone);
  }

  buildContents(): void {
    this.contents.set(
      this.headingAnchors().map((anchor) => ({
        id: anchor.name,
        text: anchor.parentElement?.textContent?.trim() ?? '',
      })),
    );
    this.updateActiveHeading();

    // opened from a link to one section: the article has only just rendered
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id) this.scrollToHeading(id, 'auto');
  }

  // the last heading that has scrolled up to the top of the reading area
  @HostListener('window:scroll')
  updateActiveHeading(): void {
    const anchors = this.headingAnchors();
    const line = window.innerHeight * 0.25;
    const page = document.documentElement;
    // a short last section never reaches the top, so the page's end counts
    const atEnd = window.scrollY + window.innerHeight >= page.scrollHeight - 4;
    const passed = atEnd
      ? anchors
      : anchors.filter((a) => a.getBoundingClientRect().top <= line);
    this.activeHeading.set((passed.at(-1) ?? anchors[0])?.name ?? '');
  }

  private headingAnchors(): HTMLAnchorElement[] {
    const root: HTMLElement | undefined = this.article()?.nativeElement;
    if (!root) return [];

    // blogs start their sections at ### ; use ## where a blog has them
    const h2s = root.querySelectorAll<HTMLAnchorElement>('h2 > a.anchor');
    return Array.from(
      h2s.length > 1
        ? h2s
        : root.querySelectorAll<HTMLAnchorElement>('h3 > a.anchor'),
    );
  }

  onContentsClick(event: MouseEvent, id: string): void {
    // leave cmd/ctrl-click to the browser (opens a new tab)
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    this.scrollToHeading(id);
  }

  private scrollToHeading(
    id: string,
    behavior: ScrollBehavior = 'smooth',
  ): void {
    const root: HTMLElement | undefined = this.article()?.nativeElement;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      behavior = 'auto';
    }

    root
      ?.querySelector(`[name="${CSS.escape(id)}"], [id="${CSS.escape(id)}"]`)
      ?.scrollIntoView({ behavior });
  }

  onMarkdownClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;

    // if the clicked element is an anchor tag
    if (target.tagName === 'A') {
      const anchor = target as HTMLAnchorElement;
      const href = anchor.getAttribute('href');

      // internal link (starts with '#')
      if (href && href.startsWith('#')) {
        event.preventDefault();

        // Use Angular's ViewportScroller to scroll to the element
        // The 'slice(1)' removes the '#' from the href
        this._viewportScroller.scrollToAnchor(href.slice(1), {
          behavior: 'smooth',
        });
      }
    }
  }
}
