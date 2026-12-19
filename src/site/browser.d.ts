// The same normalized records feed the archive, both embedded documents and search.
type SiteData = Awaited<ReturnType<typeof import('../../lib/archive-data.mts').loadArchiveData>>;
type ArchiveEvent = SiteData['inside']['EVENTS'][number] & {imgUrl?: string; docType?: string};
type OutsideDoc = SiteData['outside']['DOCS'][number];
type SitePage = import('./components/types').Page;
type ChartInstance = import('chart.js').Chart;
declare const Chart: typeof import('chart.js').Chart;
interface SiteRoute {
  page: SitePage;
  source?: 'inside' | 'outside';
  view?: string;
  type?: string;
  panel?: string;
  event?: number;
  item?: number;
  year?: number;
  compare?: string;
  details?: boolean;
}
interface OutsideHud {
  startYear: number; endYear: number; count: number;
  activeYear: number; activeCount: number; filter: string; view: string;
}
interface AreaLabel { id: string; label: string; color: string }
type Comparison = import('./components/types').Comparison;

interface Window {
  KirunaArchiveData: SiteData['inside'];
  KirunaOutsideData: SiteData['outside'];
  KirunaDiscourseData: SiteData['discourse'];
  KirunaArchiveIndex: import('../../lib/archive-search.mts').Entry[];
  KirunaText: {escape(value: unknown): string};
  KirunaRoutes: {
    parse(url: URL): SiteRoute;
    format(state: SiteRoute): string;
    isKnown(url: URL): boolean;
    update(page: SitePage, patch: Partial<SiteRoute>, replace?: boolean): void;
    page(page: SitePage): void;
    restore(): Promise<void>;
  };
  KirunaMapGeometry: {
    municipality: GeoJSON.FeatureCollection & {name: string};
    areas: Array<AreaLabel & {coords: [number, number][]}>;
  };
  EVS: ArchiveEvent[];
  CL: Record<string,string>;
  CMP_MODULES: Record<string,Comparison>;
  __kirunaIntroDoneTimer: ReturnType<typeof setTimeout>;
  __kirunaIntroEarlyDone: boolean;
  __kirunaIntroEarlyDoneType: string;
  __kirunaIntroEarlyStarted: boolean;
  __kirunaIntroEarlyStartedAt: number;
  __kirunaIntroProgressFrame(): void;
  __kirunaIntroProgressRaf: number;
  __kirunaIntroStartProgressLoop(): void;
  __kirunaIntroTryPlay(): void;
  __kirunaIntroUpdateProgress(): void;
  __kirunaIsReload: boolean;
  __kirunaPrepareIntroLogo(): void;
  _cmpFsSelectModule(key: string): void;
  _discourseChartsResizeBound: boolean;
  _discourseInitialized: boolean;
  _galleryOriginPage: string;
  _getCurrentModule(): string;
  _glbResizeBound: boolean;
  _lbBindZoom(panel: Element): void;
  _mapAreaMeta: AreaLabel[];
  _mapDetailOpen: boolean;
  _mapFsState: boolean;
  _mapPopupOpen: boolean;
  _mapTl2PreviewResizeBound: boolean;
  _openPopover(id: number): void;
  _reObserveDcPanel(panel: HTMLElement): void;
  _registerChartForLightbox(id: string, instance: ChartInstance): void;
  _resetMapChromeState(): void;
  _resizeDiscourseCharts(): void;
  _selCircles: L.Circle[];
  _selectAndOpenPopover(id: number): void;
  _selectEv(id: number): void;
  _syncMapChromeState(): void;
  _togglePopupDetail(id: string, button: HTMLElement): void;
  acknowledgeChatFabNotice(): void;
  alignHeaderCenterToParentTabs(): void;
  applyAdaptiveAppMode(): void;
  applyArchiveRoute(state: SiteRoute): Promise<void>;
  applyExternalViewState(view?: string, year?: number, event?: number): void;
  applyOutsideYearRoute(year: number, view: string): void;
  applyTimeRoute(state: Partial<SiteRoute>): Promise<void>;
  buildGallery(): Promise<void>;
  chatOriginPage: SitePage;
  clearChatSourceReturnAnchor(): void;
  closeCmpFullscreen(): void;
  closeComparePanel(opts?: {immediate?: boolean}): void;
  closeFloatingChatPanel(): void;
  closeGalleryLightbox(): void;
  flashEvent?(id: number): void;
  forceTimelineLayout(): void;
  getKirunaLeafletMap(): L.Map;
  getKirunaMainNavTabsCenterX(): number;
  getOutsideHudState(): OutsideHud;
  getOutsideSearchIndex(): Partial<OutsideDoc>[];
  getOutsideSearchWindow(): Window;
  handleChatArchiveSourceJump(turnId: string, sourceIndex: number | string): void;
  handlePanelHeaderKeydown(e: KeyboardEvent, panel: string): void;
  hideDcFixed(): void;
  initDiscourse(): void;
  isPhoneAppMode(): boolean;
  isTabletAppMode(): boolean;
  openCmpFullscreen(): void;
  openComparePanel(): void;
  openFloatingChatPanel(): void;
  openGalleryItem(source: string, id: number): void;
  openGalleryToMap(id: number): void;
  openOutsideCards(): void;
  openOutsideDocFromGallery(id: number): boolean;
  openOutsideDocSearch(id: number): boolean;
  openOutsideFromGallery(id: number, year: number): void;
  openOutsideSearchResult(id: number, year: number): void;
  openTimeline2View(view?: string, year?: number, origin?: SitePage | "preserve", id?: number): Promise<Window>;
  refreshChatUI(): void;
  refreshDiscourseNavLayout(animate?: boolean): void;
  refreshTimeline2HeaderAlignment(): void;
  refreshTimeline2Hud(state?: OutsideHud): void;
  resetTimelineOverview(): void;
  restoreGalleryItem(source: string, id: number): Promise<void>;
  scheduleResponsiveCollisionHides(): void;
  selectCmpModule(key: string): void;
  selectEvent(id: number): void;
  showPage(page: SitePage, from?: SitePage | "preserve"): void;
  showPhaseView(options?: {immediate?: boolean}): void;
  syncOutsideAdaptiveUi?(): void;
  syncEmbeddedAppMode(): void;
  syncTimelineAdaptiveUi(): void;
  toggleCompare(): void;
  toggleLegendAreaList(): void;
  togglePanel(panel: string): void;
  updateResponsiveCollisionHides(): void;
}
interface DocumentEventMap {
  mapViewChange: CustomEvent<{view: string}>;
}

interface StaggerOptions {axis?: string; distance?: number; step?: number; duration?: number}
interface HTMLElement {
  _galleryMapArrivalTimer?: ReturnType<typeof setTimeout>;
  _panelBodyTimer?: ReturnType<typeof setTimeout>;
  _panelBodyOpenRaf?: number;
  _chatSyncedScrollTop?: number;
  _chatSyncFrame?: number;
  _chatBubbleBumpTimer?: ReturnType<typeof setTimeout>;
  _cpClickAnimTimer?: ReturnType<typeof setTimeout>;
  _archiveLocateTimer?: ReturnType<typeof setTimeout>;
  _chatRail?: HTMLElement;
  _chatScrollBound?: boolean;
  _chatSyncBound?: boolean;
  _chatSourceJumpBound?: boolean;
  _keysBound?: boolean;
  _scrollBound?: boolean;
  _railScrollBound?: boolean;
  _detailAnimation?: Animation;
  _cpeFullscreenTimer?: ReturnType<typeof setTimeout>;
  _cpeFullscreenAnim?: Animation;
}
interface WindowEventMap { 'kiruna-page-change': CustomEvent<SitePage> }
