// The same normalized records feed the archive, both embedded documents and search.
type SiteData = Awaited<ReturnType<typeof import('../../lib/archive-data.mts').loadArchiveData>>;
type ArchiveEvent = SiteData['inside']['EVENTS'][number] & {imgUrl?: string; docType?: string};
type OutsideDoc = SiteData['outside']['DOCS'][number];
type SitePage = import('./components/types').Page;
type ChartInstance = import('chart.js').Chart;
interface MapSelectionOptions {
  zoomIn?: boolean;
  onPopup?(popup: HTMLElement): void;
}
interface SiteRoute {
  page: SitePage;
  fromWorkspace?: boolean;
  source?: 'inside' | 'outside';
  view?: string;
  type?: string;
  panel?: string;
  event?: number | null;
  item?: number | null;
  year?: number | null;
  compare?: string | null;
  details?: boolean;
}
interface OutsideHud {
  startYear: number | null; endYear: number | null; count: number;
  activeYear: number | null; activeCount: number; filter: string; view: string;
}
interface AreaLabel { id: string; label: string; color: string }
type Comparison = import('./components/types').Comparison;

interface Window {
  Chart?: typeof import('chart.js').Chart;
  loadDiscourseCharts(): Promise<void>;
  KirunaArchiveData: SiteData['inside'];
  KirunaOutsideData: SiteData['outside'];
  KirunaDiscourseData: SiteData['discourse'];
  KirunaSessionEntries?: import('../../lib/archive-search.mts').Entry[];
  KirunaArchiveIndex?: import('../../lib/archive-search.mts').Entry[];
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
  __kirunaFromWorkspace: boolean;
  __kirunaSkipIntro: boolean;
  __kirunaPrepareIntroLogo(): void;
  _cmpFsSelectModule(key: string): void;
  _discourseChartsResizeBound: boolean;
  _discourseInitialized: boolean;
  _galleryOriginPage: string | null;
  _getCurrentModule(): string | null;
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
  applyExternalViewState(view?: string, year?: number | null, event?: number): void;
  applyOutsideYearRoute(year: number, view: string): void;
  applyTimeRoute(state: Partial<SiteRoute>): Promise<void>;
  buildGallery(): Promise<void>;
  chatOriginPage: SitePage | null;
  clearChatSourceReturnAnchor(): void;
  showWorkspaceReturn(target: HTMLElement): void;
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
  getOutsideSearchWindow(): Window | null;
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
  openOutsideDocSearch(id: number, fromWorkspace?: boolean): boolean;
  openOutsideFromGallery(id: number, year: number | null): void;
  openOutsideSearchResult(id: number, year: number | null): Promise<void>;
  openTimeline2View(view?: string, year?: number | null, origin?: SitePage | "preserve", id?: number): Promise<Window | null | undefined>;
  refreshChatUI(): void;
  refreshDiscourseNavLayout(animate?: boolean): void;
  refreshTimeline2HeaderAlignment(): void;
  refreshTimeline2Hud(state?: OutsideHud): void;
  resetTimelineOverview(): void;
  restoreGalleryItem(source: string, id: number): Promise<void>;
  scheduleResponsiveCollisionHides(): void;
  selectCmpModule(key: string): void;
  selectEvent(id: number, options?: MapSelectionOptions): void;
  showPage(page: SitePage, from?: SitePage | "preserve"): void;
  showPhaseView(): void;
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
