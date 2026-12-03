import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Sidebar } from './sidebar';

describe('Sidebar', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Sidebar],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('should create the sidebar', () => {
    const fixture = TestBed.createComponent(Sidebar);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render all 13 navigation links', () => {
    const fixture = TestBed.createComponent(Sidebar);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;

    expect(
      element.querySelectorAll('.navigation-link').length
    ).toBe(13);
  });

  it('should list Adaptive Queue directly after Job Cards', () => {
    const fixture = TestBed.createComponent(Sidebar);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const hrefs = Array.from(
      element.querySelectorAll('.navigation-link'),
    ).map((link) => link.getAttribute('href'));

    expect(hrefs.indexOf('/adaptive-queue')).toBe(
      hrefs.indexOf('/job-cards') + 1,
    );
    expect(hrefs).toContain('/job-cards');
  });

  it('should label the Adaptive Queue link', () => {
    const fixture = TestBed.createComponent(Sidebar);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const link = element.querySelector(
      'a[href="/adaptive-queue"] .navigation-label',
    );

    expect(link?.textContent?.trim()).toBe('Adaptive Queue');
  });

  it('should show a meaningful SVG icon for every navigation item', () => {
    const fixture = TestBed.createComponent(Sidebar);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const paths = Array.from(
      element.querySelectorAll('svg.navigation-icon path'),
    ).map((path) => path.getAttribute('d'));

    // 13 single-path icons; Smart Advisor (floating assistant) and Notifications (top bar bell) are not in the sidebar.
    expect(paths).toHaveLength(13);
    expect(new Set(paths).size).toBe(13);
    expect(element.querySelectorAll('.navigation-icon').length).toBe(13);
    expect(element.querySelector('a[href="/advisor"]')).toBeNull();
    expect(element.querySelector('a[href="/notifications"]')).toBeNull();
    for (const icon of Array.from(element.querySelectorAll('.navigation-icon'))) {
      expect(icon.getAttribute('aria-hidden')).toBe('true');
      expect(icon.textContent?.trim()).toBe('');
    }
  });

  it('should group the 13 modules under three headings in the approved order', () => {
    const fixture = TestBed.createComponent(Sidebar);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const headings = Array.from(
      element.querySelectorAll('.navigation-heading'),
    ).map((h) => h.textContent?.trim());
    expect(headings).toEqual(['WORKSPACE', 'BUSINESS', 'SMART SERVICES']);

    const groups = Array.from(element.querySelectorAll('.navigation-group')).map(
      (group) =>
        Array.from(group.querySelectorAll('.navigation-link')).map((link) =>
          link.getAttribute('href'),
        ),
    );
    expect(groups).toEqual([
      ['/dashboard', '/bookings', '/vehicles', '/job-cards', '/adaptive-queue', '/mechanics'],
      ['/spare-parts', '/inventory', '/billing', '/reports', '/settings'],
      ['/drivesense', '/sos'],
    ]);
  });

  it('should label Dashboard and Roadside SOS', () => {
    const fixture = TestBed.createComponent(Sidebar);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('a[href="/dashboard"] .navigation-label')?.textContent?.trim()).toBe('Dashboard');
    expect(element.querySelector('a[href="/sos"] .navigation-label')?.textContent?.trim()).toBe('Roadside SOS');
  });


});
