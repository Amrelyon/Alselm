# Change the Style of Boundaries on a Map

## Overview

Data-driven styling for boundaries allows you to style Google boundary polygons
(such as countries, states/provinces, localities, and postal codes) on a map. To
style the fill and stroke of a boundary polygon:

1.  Use `google.maps.FeatureStyleOptions` to define style attributes
    (`fillColor`, `fillOpacity`, `strokeColor`, `strokeOpacity`,
    `strokeWeight`).
2.  Set the `style` property on a `google.maps.FeatureLayer` to either:
    -   A `google.maps.FeatureStyleFunction` containing conditional styling
        logic (evaluated over every feature in the affected feature layer).
    -   A `google.maps.FeatureStyleOptions` object directly to uniformly style
        all features in the layer.

### Prerequisites

1.  **Add a map:** Ensure you have a working map initialized using a valid **Map
    ID**.
2.  **Enable Feature Layers:** In the Google Cloud Console, configure your Map
    ID with a Map Style that enables the target boundary feature layers (for
    example, **Locality**, **Administrative Area Level 1**, **Administrative
    Area Level 2**, or **Postal Code**).

--------------------------------------------------------------------------------

## Implementation Workflow

### 1. Get a Reference to the Feature Layer

When the map initializes, call `getFeatureLayer()` on the `Map` instance (or
`mapElement.innerMap` if using the `<gmp-map>` web component), passing the
target `FeatureType` string or enum:

```javascript
// Using a string literal
const featureLayer = innerMap.getFeatureLayer('LOCALITY');

// Or using the FeatureType enum
const adminLayer = map.getFeatureLayer(google.maps.FeatureType.ADMINISTRATIVE_AREA_LEVEL_1);
```

### 2. Define and Apply the Style

Create a `FeatureStyleOptions` object and assign a `FeatureStyleFunction` to
`featureLayer.style`. To target a specific boundary polygon, inspect
`options.feature.placeId`:

```javascript
// Define a style with purple fill and border.
const featureStyleOptions = {
  strokeColor: '#810FCB',
  strokeOpacity: 1.0,
  strokeWeight: 3.0,
  fillColor: '#810FCB',
  fillOpacity: 0.5,
};

// Apply the style to a single boundary matching a Place ID.
featureLayer.style = (options) => {
  const feature = options.feature;
  if (feature.placeId === 'ChIJ0zQtYiWsVHkRk8lRoB1RNPo') {
    // Hana, HI
    return featureStyleOptions;
  }
  return null;
};
```

> **Note:** The style function is applied at the time you set the `style`
> property. To update the styling dynamically (such as on user click or state
> change), you must reassign `featureLayer.style`.

### 3. Remove Styling from a Layer

When a layer is no longer in use or you want to clear all custom boundary
styling, set `style` to `null`:

```javascript
featureLayer.style = null;
```

--------------------------------------------------------------------------------

## Complete Examples

### Example 1: Highlight a Single Boundary Using `<gmp-map>`

This example highlights a single locality boundary (`Hana, HI`) using the
`<gmp-map>` web component.

#### HTML

```html
<!DOCTYPE html>
<html>
  <head>
    <title>Boundaries Simple</title>
    <link rel="stylesheet" type="text/css" href="./style.css" />
    <script type="module" src="./index.js"></script>
    <script>
      (g=>{var h,a,k,p="The Google Maps JavaScript API",c="google",l="importLibrary",q="__ib__",m=document,b=window;b=b[c]||(b[c]={});var d=b.maps||(b.maps={}),r=new Set,e=new URLSearchParams,u=()=>h||(h=new Promise(async(f,n)=>{await (a=m.createElement("script"));e.set("libraries",[...r]+"");for(k in g)e.set(k.replace(/[A-Z]/g,t=>"_"+t[0].toLowerCase()),g[k]);e.set("callback",c+".maps."+q);a.src=`https://maps.${c}apis.com/maps/api/js?`+e;d[q]=f;a.onerror=()=>h=n(Error(p+" could not load."));a.nonce=m.querySelector("script[nonce]")?.nonce||"";m.head.append(a)}));d[l]?console.warn(p+" only loads once. Ignoring:",g):d[l]=(f,...n)=>r.add(f)&&u().then(()=>d[l](f,...n))})({
        key: "YOUR_API_KEY"
      });
    </script>
  </head>
  <body>
    <gmp-map
      center="20.773,-156.01"
      zoom="12"
      map-id="8b37d7206ccf0121d4414bb0"
      internal-usage-attribution-ids="gmp_git_agentskills_v1">
    </gmp-map>
  </body>
</html>
```

#### CSS (`style.css`)

```css
gmp-map {
  height: 100%;
}

html,
body {
  height: 100%;
  margin: 0;
  padding: 0;
}
```

#### TypeScript / JavaScript (`index.ts`)

```typescript
let featureLayer: google.maps.FeatureLayer;

async function init() {
  // Request needed libraries.
  await google.maps.importLibrary('maps');

  // Get the gmp-map element and inner map.
  const mapElement = document.querySelector('gmp-map')!;
  const innerMap = mapElement.innerMap;

  // Get the feature layer (must be enabled in the Cloud Console for your Map ID).
  featureLayer = innerMap.getFeatureLayer('LOCALITY');

  // Define a style with purple fill and border.
  const featureStyleOptions: google.maps.FeatureStyleOptions = {
    strokeColor: '#810FCB',
    strokeOpacity: 1.0,
    strokeWeight: 3.0,
    fillColor: '#810FCB',
    fillOpacity: 0.5,
  };

  // Apply the style to a single boundary.
  featureLayer.style = (options: google.maps.FeatureStyleFunctionOptions) => {
    const feature = options.feature as google.maps.PlaceFeature;
    if (feature.placeId === 'ChIJ0zQtYiWsVHkRk8lRoB1RNPo') {
      // Hana, HI
      return featureStyleOptions;
    }
    return null;
  };
}

void init();
```

--------------------------------------------------------------------------------

### Example 2: Choropleth Map Styling by Place ID

You can build a choropleth map by mapping a dataset keyed by `placeId` inside
your `FeatureStyleFunction`.

Source:
[samples/boundaries-choropleth/index.ts](https://github.com/googlemaps/js-samples/blob/HEAD/samples/boundaries-choropleth/index.ts?utm_campaign=gmp_git_agentskills_v1)

```typescript
async function initMap() {
  const { Map } = await google.maps.importLibrary("maps") as google.maps.MapsLibrary;

  const map = new Map(document.getElementById('map') as HTMLElement, {
    center: { lat: 40.76, lng: -101.64 },
    zoom: 5,
    // Configure this Map ID in Cloud Console with "Administrative Area Level 1" enabled.
    mapId: '7ba16be0c9375fa7',
    internalUsageAttributionIds: ['gmp_git_agentskills_v1'],
  });

  const featureLayer = map.getFeatureLayer(google.maps.FeatureType.ADMINISTRATIVE_AREA_LEVEL_1);

  // Population data keyed by state Place ID.
  const states: Record<string, number> = {
    "ChIJdf5LHzR_hogR6czIUzU0VV4": 5039877,  // Alabama
    "ChIJG8CuwJzfAFQRNduKqSde27w": 732673,   // Alaska
    "ChIJaxhMy-sIK4cRcc3Bf7EnOUI": 7276316,  // Arizona
    "ChIJPV4oX_65j4ARVW8IJ6IJUYs": 39237836, // California
    "ChIJSTKCCzZwQIYRPN4IGI8c6xY": 29527941, // Texas
    "ChIJqaUj8fBLzEwRZ5UY3sHGz90": 19835913, // New York
  };

  featureLayer.style = (featureStyleFunctionOptions) => {
    const placeFeature = featureStyleFunctionOptions.feature as google.maps.PlaceFeature;
    const population = states[placeFeature.placeId];

    let fillColor;
    // Specify colors using Named ('green'), Hex ('#FF0000'), RGB, or HSL strings.
    if (population < 2000000) {
      fillColor = 'green';
    } else if (population < 5000000) {
      fillColor = 'red';
    } else if (population < 10000000) {
      fillColor = 'blue';
    } else if (population < 40000000) {
      fillColor = 'yellow';
    }

    return {
      fillColor,
      fillOpacity: 0.5,
    };
  };
}

initMap();
```

--------------------------------------------------------------------------------

### Example 3: Dynamic Boundary Lookup via Places Text Search

If you don't know the `placeId` ahead of time, you can dynamically look up a
region using `Place.searchByText()` with `includedType` matching the target
boundary layer (e.g., `'locality'`), and then style the boundary.

Source:
[samples/boundaries-text-search/index.ts](https://github.com/googlemaps/js-samples/blob/HEAD/samples/boundaries-text-search/index.ts?utm_campaign=gmp_git_agentskills_v1)

```typescript
let map: google.maps.Map;
let featureLayer: google.maps.FeatureLayer;
const center = { lat: 41.059, lng: -124.151 }; // Trinidad, CA

async function initMap() {
  const { Map } = await google.maps.importLibrary("maps") as google.maps.MapsLibrary;

  map = new Map(document.getElementById('map') as HTMLElement, {
    center: center,
    zoom: 15,
    mapId: 'a3efe1c035bad51b', // Substitute your own Map ID with "Locality" enabled
    internalUsageAttributionIds: ['gmp_git_agentskills_v1'],
  });

  featureLayer = map.getFeatureLayer(google.maps.FeatureType.LOCALITY);

  await findBoundary();
}

async function findBoundary() {
  const { Place } = await google.maps.importLibrary("places") as google.maps.PlacesLibrary;

  const request = {
    query: 'Trinidad, CA',
    fields: ['id', 'location'],
    includedType: 'locality',
    locationBias: center,
    internalUsageAttributionIds: ['gmp_git_agentskills_v1'],
  };

  const { places } = await Place.searchByText(request);

  if (places.length) {
    const place = places[0];
    styleBoundary(place.id);
    if (place.location) {
      map.setCenter(place.location);
    }
  } else {
    console.log('No results');
  }
}

function styleBoundary(placeId: string) {
  const styleFill: google.maps.FeatureStyleOptions = {
    strokeColor: '#810FCB',
    strokeOpacity: 1.0,
    strokeWeight: 3.0,
    fillColor: '#810FCB',
    fillOpacity: 0.5,
  };

  featureLayer.style = (params) => {
    const feature = params.feature as google.maps.PlaceFeature;
    if (feature.placeId === placeId) {
      return styleFill;
    }
    return null;
  };
}

initMap();
```

--------------------------------------------------------------------------------

### Example 4: Interactive Click and Hover Styling on Boundaries

To make boundary polygons interactive (respond to `click` or `mousemove`
events), **polygons must have a visible fill or stroke** (for example,
`fillOpacity: 0.1`). When an event fires, update your state and reassign
`featureLayer.style = applyStyle`.

Source:
[samples/boundaries-click/index.ts](https://github.com/googlemaps/js-samples/blob/HEAD/samples/boundaries-click/index.ts?utm_campaign=gmp_git_agentskills_v1)

```typescript
let map: google.maps.Map;
let featureLayer: google.maps.FeatureLayer;
let lastInteractedFeatureIds: string[] = [];
let lastClickedFeatureIds: string[] = [];

const styleDefault: google.maps.FeatureStyleOptions = {
  strokeColor: '#810FCB',
  strokeOpacity: 1.0,
  strokeWeight: 2.0,
  fillColor: 'white',
  fillOpacity: 0.1, // Polygons must be visible to receive pointer events.
};

const styleClicked: google.maps.FeatureStyleOptions = {
  ...styleDefault,
  fillColor: '#810FCB',
  fillOpacity: 0.5,
};

const styleMouseMove: google.maps.FeatureStyleOptions = {
  ...styleDefault,
  strokeWeight: 4.0,
};

function applyStyle(params: google.maps.FeatureStyleFunctionOptions) {
  const placeId = (params.feature as google.maps.PlaceFeature).placeId;
  if (lastClickedFeatureIds.includes(placeId)) {
    return styleClicked;
  }
  if (lastInteractedFeatureIds.includes(placeId)) {
    return styleMouseMove;
  }
  return styleDefault;
}

async function initMap() {
  const { Map } = await google.maps.importLibrary('maps') as google.maps.MapsLibrary;

  map = new Map(document.getElementById('map') as HTMLElement, {
    center: { lat: 39.23, lng: -105.73 },
    zoom: 8,
    mapId: 'a3efe1c035bad51b', // Substitute your Map ID with 'Administrative Area Level 2' enabled
    mapTypeControl: false,
    internalUsageAttributionIds: ['gmp_git_agentskills_v1'],
  });

  featureLayer = map.getFeatureLayer(google.maps.FeatureType.ADMINISTRATIVE_AREA_LEVEL_2);

  featureLayer.addListener('click', (e: google.maps.FeatureMouseEvent) => {
    lastClickedFeatureIds = e.features.map(f => (f as google.maps.PlaceFeature).placeId);
    lastInteractedFeatureIds = [];
    featureLayer.style = applyStyle;
  });

  featureLayer.addListener('mousemove', (e: google.maps.FeatureMouseEvent) => {
    lastInteractedFeatureIds = e.features.map(f => (f as google.maps.PlaceFeature).placeId);
    featureLayer.style = applyStyle;
  });

  // Clear hover state when the mouse leaves the feature layer onto the base map.
  map.addListener('mousemove', () => {
    if (lastInteractedFeatureIds.length) {
      lastInteractedFeatureIds = [];
      featureLayer.style = applyStyle;
    }
  });

  // Apply initial default style so polygons can receive click/hover events.
  featureLayer.style = applyStyle;
}

initMap();
```

--------------------------------------------------------------------------------

## Best Practices & Troubleshooting

-   **Deterministic Style Functions:** The `FeatureStyleFunction` must always
    return consistent, deterministic results when applied over features. For
    example, if you want to randomly color a set of features, compute the random
    assignment outside the `FeatureStyleFunction` (e.g., in a lookup table)
    rather than generating random values inside the style function.
-   **Performance Optimization:** Because `FeatureStyleFunction` runs over every
    visible feature in the layer:
    -   Enable only the feature layers you need in your Map Style.
    -   Set `featureLayer.style = null` when a layer is no longer in use.
-   **Mismatched Feature Types:** If a specified `placeId` is not found or does
    not match the selected feature layer type, the style is not applied. For
    example, attempting to style a `POSTAL_CODE` layer using the Place ID for
    "New York City" (`LOCALITY`) will result in no style being rendered.
-   **Pointer Events Require Visibility:** Unstyled boundaries (or boundaries
    where `fillOpacity` and `strokeOpacity` are `0` or `null`) will not trigger
    `click` or `mousemove` events on the `FeatureLayer`. Set a minimal
    `fillOpacity` (such as `0.01` or `0.1`) on your default style if you need
    pointer interactivity across all polygons in the layer.
