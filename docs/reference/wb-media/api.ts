export namespace Api {
  export type HostRange = {
    vol_range_from: number;
    vol_range_to: number;
    host: string;
  };

  type RouteMapEntry = {
    method: 'range';
    hosts: HostRange[];
  };

  type RouteMaps = {
    mediabasket_route_map: RouteMapEntry[];
    feedback_route_map: RouteMapEntry[];
    content_route_map: RouteMapEntry[];
    staticbasket_route_map: RouteMapEntry[];
    videonme_route_map: RouteMapEntry[];
  };

  type OriginRouteMaps = {
    wibesbasket_route_map: RouteMapEntry[];
    mediabasket_route_map: RouteMapEntry[];
    staticbasket_route_map: RouteMapEntry[];
    videofeedback_route_map: RouteMapEntry[];
    content_route_map: RouteMapEntry[];
    videonme_route_map: RouteMapEntry[];
    feedback_route_map: RouteMapEntry[];
  };

  export type Response = {
    recommend: RouteMaps;
    origin: OriginRouteMaps;
    metrics_url: string;
  };
}
