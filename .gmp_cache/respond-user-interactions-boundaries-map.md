# Respond to User Interactions with Boundaries on a Map

## Overview

You can make a feature layer respond to `mousemove` and `click` events, and use
those events to dynamically style boundary polygons and retrieve metadata about
the interacted boundary. When a boundary is clicked or hovered over, the event
returns `google.maps.PlaceFeature` instances containing information such as the
Place ID (`placeId`), feature type (`featureType`), and a `fetchPlace()` method
to retrieve the display name (`displayName`).

## Prerequisites

1.  **Interactive Map**: An initialized Google Map using either `<gmp-map>` web
    components or `google.maps.Map`.
2.  **Configured Map ID**: In the Google Cloud Console, configure a Map ID
    linked to a map style that has the target Data-Driven Styling feature layer
    enabled (for example, `ADMINISTRATIVE_AREA_LEVEL_2` or `LOCALITY`).
3.  **Visible Fill Style**: Boundary polygons must be visible on the map to
    receive interaction events. Ensure your default feature style sets
    `fillOpacity` to `0.1` or greater.

## Implementation Workflow

### 1. Register Feature Layer and Map Event Listeners

Retrieve the target feature layer from the map using `getFeatureLayer()` and
register listeners for `click` and `mousemove` using `addListener()`. Also
register a `mousemove` listener on the map itself to clear hover states when the
cursor moves outside of interactive feature layers.

```typescript
// Retrieve the feature layer from the map
featureLayer = innerMap.getFeatureLayer('ADMINISTRATIVE_AREA_LEVEL_2');

// Add event listeners for the feature layer
featureLayer.addListener('click', handleClick);
featureLayer.addListener('mousemove', handleMouseMove);

// Clear hover state when the mouse moves over areas of the map without feature layer listeners
innerMap.addListener('mousemove', () => {
    if (lastInteractedFeatureIds?.length) {
        lastInteractedFeatureIds = [];
        featureLayer.style = applyStyle;
    }
});
```

### 2. Handle Click and Hover Events

Create event handler functions that accept a `google.maps.FeatureMouseEvent`.
Extract the `placeId` from the `event.features` array to track which boundaries
are currently clicked or hovered, and re-assign `featureLayer.style` to trigger
a style update.

```typescript
let lastInteractedFeatureIds: string[] = [];
let lastClickedFeatureIds: string[] = [];

function handleClick(event: google.maps.FeatureMouseEvent) {
    lastClickedFeatureIds = event.features.map(
        (f) => (f as google.maps.PlaceFeature).placeId
    );
    lastInteractedFeatureIds = [];
    featureLayer.style = applyStyle;
    void createInfoWindow(event);
}

function handleMouseMove(event: google.maps.FeatureMouseEvent) {
    lastInteractedFeatureIds = event.features.map(
        (f) => (f as google.maps.PlaceFeature).placeId
    );
    featureLayer.style = applyStyle;
}
```

### 3. Define a Conditional Feature Style Function

Define style objects (`google.maps.FeatureStyleOptions`) for default, hovered
(`mousemove`), and selected (`click`) states. Implement a styling function
(`google.maps.FeatureStyleFunction`) that checks the feature's `placeId` against
your tracked arrays and returns the corresponding style.

> **Important:** The default style must have a `fillOpacity` of `0.1` or higher
> so that the polygon interior is rendered and can capture pointer events.

```typescript
// Default style: stroke and fill with minimum opacity value so polygons receive events
const styleDefault: google.maps.FeatureStyleOptions = {
    strokeColor: '#810FCB',
    strokeOpacity: 1.0,
    strokeWeight: 2.0,
    fillColor: 'white',
    fillOpacity: 0.1, // Required to receive pointer events
};

// Style for the clicked polygon
const styleClicked: google.maps.FeatureStyleOptions = {
    ...styleDefault,
    fillColor: '#810FCB',
    fillOpacity: 0.5,
};

// Style for the polygon on mouse move
const styleMouseMove: google.maps.FeatureStyleOptions = {
    ...styleDefault,
    strokeWeight: 4.0,
};

// Feature style function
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
```

### 4. Fetch Boundary Details and Display an InfoWindow

To display boundary metadata on click, access the first feature in
`event.features`, call `await feature.fetchPlace()` to retrieve the `Place`
instance, and populate a `google.maps.InfoWindow` at `event.latLng`.

```typescript
async function createInfoWindow(event: google.maps.FeatureMouseEvent) {
    const feature = event.features[0] as google.maps.PlaceFeature;
    if (!feature.placeId) return;

    // Fetch the Place instance from the selected feature
    const place = await feature.fetchPlace();

    const content = document.createElement('div');

    const nameText = document.createElement('span');
    nameText.textContent = `Display name: ${place.displayName}`;
    const placeIdText = document.createElement('span');
    placeIdText.textContent = `Place ID: ${feature.placeId}`;
    const featureTypeText = document.createElement('span');
    featureTypeText.textContent = `Feature type: ${feature.featureType}`;

    content.appendChild(nameText);
    content.appendChild(document.createElement('br'));
    content.appendChild(placeIdText);
    content.appendChild(document.createElement('br'));
    content.appendChild(featureTypeText);

    infoWindow.setContent(content);
    infoWindow.setPosition(event.latLng);
    infoWindow.open({
        map: innerMap,
        shouldFocus: false,
    });
}
```

--------------------------------------------------------------------------------

## Complete Example (Web Component `<gmp-map>`)

The following complete example uses the `<gmp-map>` web component to highlight
Administrative Area Level 2 boundaries on hover and display an info window with
boundary details on click.

### HTML (`index.html`)

```html
<!DOCTYPE html>
<html>
    <head>
        <title>Handle Region Boundary Click Event</title>
        <link rel="stylesheet" type="text/css" href="./style.css" />
        <script type="module" src="./index.js"></script>
        <script>
            (g=>{var h,a,k,p="The Google Maps JavaScript API",c="google",l="importLibrary",q="__ib__",m=document,b=window;b=b[c]||(b[c]={});var d=b.maps||(b.maps={}),r=new Set,e=new URLSearchParams,u=()=>h||(h=new Promise(async(f,n)=>{await (a=m.createElement("script"));e.set("libraries",[...r]+"");for(k in g)e.set(k.replace(/[A-Z]/g,t=>"_"+t[0].toLowerCase()),g[k]);e.set("callback",c+".maps."+q);a.src=`https://maps.${c}apis.com/maps/api/js?`+e;d[q]=f;a.onerror=()=>h=n(Error(p+" could not load."));a.nonce=m.querySelector("script[nonce]")?.nonce||"";m.head.append(a)}));d[l]?console.warn(p+" only loads once. Ignoring:",g):d[l]=(f,...n)=>r.add(f)&&u().then(()=>d[l](f,...n))})({
                key: "GOOGLE_MAPS_API_KEY"
            });
        </script>
    </head>
    <body>
        <gmp-map
            center="39.23,-105.73"
            zoom="8"
            map-id="8b37d7206ccf0121a2634fd5"
            internal-usage-attribution-ids="gmp_git_agentskills_v1"></gmp-map>
    </body>
</html>
```

### CSS (`style.css`)

```css
/* Always set the map height explicitly to define the size of the element that contains the map. */
gmp-map {
    height: 100%;
}

/* Makes the sample page fill the window. */
html,
body {
    height: 100%;
    margin: 0;
    padding: 0;
}
```

### TypeScript (`index.ts`)

```typescript
let innerMap: google.maps.Map;
let featureLayer: google.maps.FeatureLayer;
let infoWindow: google.maps.InfoWindow;
let lastInteractedFeatureIds: string[] = [];
let lastClickedFeatureIds: string[] = [];

function handleClick(event: google.maps.FeatureMouseEvent) {
    lastClickedFeatureIds = event.features.map(
        (f) => (f as google.maps.PlaceFeature).placeId
    );
    lastInteractedFeatureIds = [];
    featureLayer.style = applyStyle;
    void createInfoWindow(event);
}

function handleMouseMove(event: google.maps.FeatureMouseEvent) {
    lastInteractedFeatureIds = event.features.map(
        (f) => (f as google.maps.PlaceFeature).placeId
    );
    featureLayer.style = applyStyle;
}

async function init() {
    // Request needed libraries.
    const { InfoWindow } = await google.maps.importLibrary('maps') as google.maps.MapsLibrary;

    // Get the gmp-map element and its inner map.
    const mapElement = document.querySelector('gmp-map') as google.maps.MapElement;
    innerMap = mapElement.innerMap;

    // Set map options.
    innerMap.setOptions({
        mapTypeControl: false,
        internalUsageAttributionIds: ['gmp_git_agentskills_v1'],
    });

    // Add the feature layer.
    featureLayer = innerMap.getFeatureLayer('ADMINISTRATIVE_AREA_LEVEL_2');

    // Add the event listeners for the feature layer.
    featureLayer.addListener('click', handleClick);
    featureLayer.addListener('mousemove', handleMouseMove);

    // Map event listener to reset hover state when leaving the feature layer.
    innerMap.addListener('mousemove', () => {
        if (lastInteractedFeatureIds?.length) {
            lastInteractedFeatureIds = [];
            featureLayer.style = applyStyle;
        }
    });

    // Create the infoWindow.
    infoWindow = new InfoWindow();
    // Apply style on load, to enable clicking.
    featureLayer.style = applyStyle;
}

async function createInfoWindow(event: google.maps.FeatureMouseEvent) {
    const feature = event.features[0] as google.maps.PlaceFeature;
    if (!feature.placeId) return;

    // Get the place instance from the selected feature.
    const place = await feature.fetchPlace();

    // Create a new div to hold the text content safely.
    const content = document.createElement('div');

    const nameText = document.createElement('span');
    nameText.textContent = `Display name: ${place.displayName}`;
    const placeIdText = document.createElement('span');
    placeIdText.textContent = `Place ID: ${feature.placeId}`;
    const featureTypeText = document.createElement('span');
    featureTypeText.textContent = `Feature type: ${feature.featureType}`;

    content.appendChild(nameText);
    content.appendChild(document.createElement('br'));
    content.appendChild(placeIdText);
    content.appendChild(document.createElement('br'));
    content.appendChild(featureTypeText);

    updateInfoWindow(content, event.latLng);
}

const styleDefault: google.maps.FeatureStyleOptions = {
    strokeColor: '#810FCB',
    strokeOpacity: 1.0,
    strokeWeight: 2.0,
    fillColor: 'white',
    fillOpacity: 0.1, // Polygons must be visible to receive events.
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

function updateInfoWindow(
    content: HTMLElement,
    center: google.maps.LatLng | google.maps.LatLngLiteral | null | undefined
) {
    infoWindow.setContent(content);
    infoWindow.setPosition(center);
    infoWindow.open({
        map: innerMap,
        shouldFocus: false,
    });
}

void init();
```

--------------------------------------------------------------------------------

## Alternative Pattern: Standard `google.maps.Map` Instantiation

If you are instantiating the map directly onto a `<div>` element using `new
Map()` rather than `<gmp-map>`, configure the `mapId` and
`internalUsageAttributionIds` inside `google.maps.MapOptions`:

Source:
[https://github.com/googlemaps/js-samples/blob/HEAD/samples/boundaries-click/index.ts](https://github.com/googlemaps/js-samples/blob/HEAD/samples/boundaries-click/index.ts?utm_campaign=gmp_git_agentskills_v1)

```typescript
async function initMap() {
  const { Map, InfoWindow } = await google.maps.importLibrary('maps') as google.maps.MapsLibrary;

  map = new Map(document.getElementById('map') as HTMLElement, {
    center: { lat: 39.23, lng: -105.73 },
    zoom: 8,
    // Configure your Map ID in the Cloud Console with 'Administrative Area Level 2' enabled.
    mapId: 'a3efe1c035bad51b', // Substitute your own map ID.
    mapTypeControl: false,
    internalUsageAttributionIds: ['gmp_git_agentskills_v1'],
  });

  featureLayer = map.getFeatureLayer(google.maps.FeatureType.ADMINISTRATIVE_AREA_LEVEL_2);

  featureLayer.addListener('click', handleClick);
  featureLayer.addListener('mousemove', handleMouseMove);

  map.addListener('mousemove', () => {
    if (lastInteractedFeatureIds?.length) {
      lastInteractedFeatureIds = [];
      featureLayer.style = applyStyle;
    }
  });

  infoWindow = new InfoWindow({});
  featureLayer.style = applyStyle;
}
```
