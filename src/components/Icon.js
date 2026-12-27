import React from 'react';
import Svg, { Path, Circle, Rect, Line, Polyline } from 'react-native-svg';

export default function Icon({ name, size = 22, color = '#F5F7FA', strokeWidth = 1.9, filled = false }) {
  const props = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
  };
  const strokeProps = {
    stroke: color,
    strokeWidth,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  };

  switch (name) {
    case 'home':
      return (
        <Svg {...props}>
          <Path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1v-9.5z" {...strokeProps} fill={filled ? color : 'none'} fillOpacity={filled ? 0.2 : 0} />
        </Svg>
      );
    case 'video':
      return (
        <Svg {...props}>
          <Rect x="2" y="5" width="15" height="14" rx="3" {...strokeProps} fill={filled ? color : 'none'} fillOpacity={filled ? 0.2 : 0} />
          <Path d="M17 10l5-3v10l-5-3v-4z" {...strokeProps} fill={filled ? color : 'none'} fillOpacity={filled ? 0.2 : 0} />
        </Svg>
      );
    case 'image':
      return (
        <Svg {...props}>
          <Rect x="3" y="3" width="18" height="18" rx="3" {...strokeProps} fill={filled ? color : 'none'} fillOpacity={filled ? 0.16 : 0} />
          <Circle cx="8.5" cy="8.5" r="1.6" fill={color} />
          <Path d="M21 15l-4.5-4.5L7 20" {...strokeProps} />
        </Svg>
      );
    case 'shield':
      return (
        <Svg {...props}>
          <Path d="M12 2.5L4.5 5.5v6c0 5.1 3.3 8.9 7.5 10 4.2-1.1 7.5-4.9 7.5-10v-6L12 2.5z" {...strokeProps} fill={filled ? color : 'none'} fillOpacity={filled ? 0.2 : 0} />
          <Path d="M9.5 12l1.8 1.8 3.6-3.6" {...strokeProps} />
        </Svg>
      );
    case 'lock':
      return (
        <Svg {...props}>
          <Rect x="4" y="11" width="16" height="10" rx="2.5" {...strokeProps} fill={filled ? color : 'none'} fillOpacity={filled ? 0.2 : 0} />
          <Path d="M8 11V7.5a4 4 0 0 1 8 0V11" {...strokeProps} />
          <Circle cx="12" cy="16" r="1.2" fill={color} />
        </Svg>
      );
    case 'unlock':
      return (
        <Svg {...props}>
          <Rect x="4" y="11" width="16" height="10" rx="2.5" {...strokeProps} />
          <Path d="M8 11V7.5a4 4 0 0 1 7.6-1.7" {...strokeProps} />
        </Svg>
      );
    case 'settings':
      return (
        <Svg {...props}>
          <Circle cx="12" cy="12" r="3" {...strokeProps} />
          <Path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" {...strokeProps} />
        </Svg>
      );
    case 'search':
      return (
        <Svg {...props}>
          <Circle cx="11" cy="11" r="7" {...strokeProps} />
          <Line x1="20" y1="20" x2="16.2" y2="16.2" {...strokeProps} />
        </Svg>
      );
    case 'grid':
      return (
        <Svg {...props}>
          <Rect x="3" y="3" width="7.5" height="7.5" rx="1.8" {...strokeProps} />
          <Rect x="13.5" y="3" width="7.5" height="7.5" rx="1.8" {...strokeProps} />
          <Rect x="3" y="13.5" width="7.5" height="7.5" rx="1.8" {...strokeProps} />
          <Rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.8" {...strokeProps} />
        </Svg>
      );
    case 'list':
      return (
        <Svg {...props}>
          <Line x1="8" y1="6" x2="21" y2="6" {...strokeProps} />
          <Line x1="8" y1="12" x2="21" y2="12" {...strokeProps} />
          <Line x1="8" y1="18" x2="21" y2="18" {...strokeProps} />
          <Circle cx="4" cy="6" r="1.2" fill={color} />
          <Circle cx="4" cy="12" r="1.2" fill={color} />
          <Circle cx="4" cy="18" r="1.2" fill={color} />
        </Svg>
      );
    case 'play':
      return (
        <Svg {...props}>
          <Path d="M7 4.5l13 7.5-13 7.5V4.5z" {...strokeProps} fill={filled ? color : 'none'} />
        </Svg>
      );
    case 'pause':
      return (
        <Svg {...props}>
          <Rect x="6" y="4" width="4.5" height="16" rx="1.2" fill={color} />
          <Rect x="13.5" y="4" width="4.5" height="16" rx="1.2" fill={color} />
        </Svg>
      );
    case 'prev':
      return (
        <Svg {...props}>
          <Path d="M19 5L9 12l10 7V5z" fill={color} />
          <Line x1="5" y1="5" x2="5" y2="19" {...strokeProps} />
        </Svg>
      );
    case 'next':
      return (
        <Svg {...props}>
          <Path d="M5 5l10 7-10 7V5z" fill={color} />
          <Line x1="19" y1="5" x2="19" y2="19" {...strokeProps} />
        </Svg>
      );
    case 'back':
      return (
        <Svg {...props}>
          <Polyline points="15 18 9 12 15 6" {...strokeProps} />
        </Svg>
      );
    case 'chevronRight':
      return (
        <Svg {...props}>
          <Polyline points="9 18 15 12 9 6" {...strokeProps} />
        </Svg>
      );
    case 'plus':
      return (
        <Svg {...props}>
          <Line x1="12" y1="5" x2="12" y2="19" {...strokeProps} />
          <Line x1="5" y1="12" x2="19" y2="12" {...strokeProps} />
        </Svg>
      );
    case 'close':
      return (
        <Svg {...props}>
          <Line x1="18" y1="6" x2="6" y2="18" {...strokeProps} />
          <Line x1="6" y1="6" x2="18" y2="18" {...strokeProps} />
        </Svg>
      );
    case 'folder':
      return (
        <Svg {...props}>
          <Path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" {...strokeProps} />
        </Svg>
      );
    case 'heart':
      return (
        <Svg {...props}>
          <Path
            d="M12 20.5s-7.5-4.8-9.3-9.3C1.4 7.8 3.6 4.5 7.2 4.5c2 0 3.7 1.1 4.8 2.8 1.1-1.7 2.8-2.8 4.8-2.8 3.6 0 5.8 3.3 4.5 6.7-1.8 4.5-9.3 9.3-9.3 9.3z"
            {...strokeProps}
            fill={filled ? color : 'none'}
          />
        </Svg>
      );
    case 'share':
      return (
        <Svg {...props}>
          <Circle cx="18" cy="5.5" r="2.5" {...strokeProps} />
          <Circle cx="6" cy="12" r="2.5" {...strokeProps} />
          <Circle cx="18" cy="18.5" r="2.5" {...strokeProps} />
          <Line x1="8.3" y1="10.8" x2="15.7" y2="6.7" {...strokeProps} />
          <Line x1="8.3" y1="13.2" x2="15.7" y2="17.3" {...strokeProps} />
        </Svg>
      );
    case 'trash':
      return (
        <Svg {...props}>
          <Polyline points="3 6 5 6 21 6" {...strokeProps} />
          <Path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6h14" {...strokeProps} />
        </Svg>
      );
    case 'rotate':
      return (
        <Svg {...props}>
          <Path d="M21 12a9 9 0 1 1-3-6.7L21 8" {...strokeProps} />
          <Polyline points="21 3 21 8 16 8" {...strokeProps} />
        </Svg>
      );
    case 'info':
      return (
        <Svg {...props}>
          <Circle cx="12" cy="12" r="9" {...strokeProps} />
          <Line x1="12" y1="11" x2="12" y2="16.5" {...strokeProps} />
          <Circle cx="12" cy="7.5" r="1" fill={color} />
        </Svg>
      );
    case 'sun':
      return (
        <Svg {...props}>
          <Circle cx="12" cy="12" r="4" {...strokeProps} />
          <Line x1="12" y1="2.5" x2="12" y2="5" {...strokeProps} />
          <Line x1="12" y1="19" x2="12" y2="21.5" {...strokeProps} />
          <Line x1="2.5" y1="12" x2="5" y2="12" {...strokeProps} />
          <Line x1="19" y1="12" x2="21.5" y2="12" {...strokeProps} />
          <Line x1="5.3" y1="5.3" x2="7.1" y2="7.1" {...strokeProps} />
          <Line x1="16.9" y1="16.9" x2="18.7" y2="18.7" {...strokeProps} />
          <Line x1="5.3" y1="18.7" x2="7.1" y2="16.9" {...strokeProps} />
          <Line x1="16.9" y1="7.1" x2="18.7" y2="5.3" {...strokeProps} />
        </Svg>
      );
    case 'volume':
      return (
        <Svg {...props}>
          <Path d="M11 5L6 9H2v6h4l5 4V5z" {...strokeProps} />
          <Path d="M15.5 8.5a5 5 0 0 1 0 7" {...strokeProps} />
          <Path d="M19 5a10 10 0 0 1 0 14" {...strokeProps} />
        </Svg>
      );
    case 'fullscreen':
      return (
        <Svg {...props}>
          <Path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" {...strokeProps} />
        </Svg>
      );
    case 'pip':
      return (
        <Svg {...props}>
          <Rect x="2" y="4" width="20" height="16" rx="2.5" {...strokeProps} />
          <Rect x="11.5" y="11" width="7.5" height="6" rx="1.2" fill={color} />
        </Svg>
      );
    case 'subtitles':
      return (
        <Svg {...props}>
          <Rect x="2" y="5" width="20" height="14" rx="2.5" {...strokeProps} />
          <Line x1="6" y1="12" x2="11" y2="12" {...strokeProps} />
          <Line x1="14" y1="12" x2="18" y2="12" {...strokeProps} />
          <Line x1="6" y1="15.5" x2="15" y2="15.5" {...strokeProps} />
        </Svg>
      );
    case 'audio':
      return (
        <Svg {...props}>
          <Path d="M9 18V5l12-2v13" {...strokeProps} />
          <Circle cx="6" cy="18" r="3" {...strokeProps} />
          <Circle cx="18" cy="16" r="3" {...strokeProps} />
        </Svg>
      );
    case 'fingerprint':
      return (
        <Svg {...props}>
          <Path d="M12 10a2 2 0 0 0-2 2c0 1.4-.3 3.5-1 5" {...strokeProps} />
          <Path d="M14 13.12c0 2.38-.5 5.1-1.5 6.88" {...strokeProps} />
          <Path d="M17.29 21.02c.12-.6.43-2.3.5-3.02" {...strokeProps} />
          <Path d="M2 12a10 10 0 0 1 18-6" {...strokeProps} />
          <Path d="M2 16h.01" {...strokeProps} />
          <Path d="M21.8 16c.2-2 .131-5.354 0-6" {...strokeProps} />
          <Path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" {...strokeProps} />
          <Path d="M8.65 22c.21-.66.45-1.32.57-2" {...strokeProps} />
          <Path d="M9 6.8a6 6 0 0 1 9 5.2v2" {...strokeProps} />
        </Svg>
      );
    case 'cloud':
      return (
        <Svg {...props}>
          <Path d="M17.5 19H7a4.5 4.5 0 0 1-.8-8.92A6 6 0 0 1 17.7 8.5 3.8 3.8 0 0 1 17.5 19z" {...strokeProps} />
        </Svg>
      );
    case 'download':
      return (
        <Svg {...props}>
          <Path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" {...strokeProps} />
          <Polyline points="7 10 12 15 17 10" {...strokeProps} />
          <Line x1="12" y1="15" x2="12" y2="3" {...strokeProps} />
        </Svg>
      );
    case 'backspace':
      return (
        <Svg {...props}>
          <Path d="M21 6H8l-6 6 6 6h13a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2z" {...strokeProps} />
          <Line x1="16.5" y1="9.5" x2="11.5" y2="14.5" {...strokeProps} />
          <Line x1="11.5" y1="9.5" x2="16.5" y2="14.5" {...strokeProps} />
        </Svg>
      );
    case 'refresh':
      return (
        <Svg {...props}>
          <Path d="M23 4v6h-6" {...strokeProps} />
          <Path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" {...strokeProps} />
        </Svg>
      );
    case 'check':
      return (
        <Svg {...props}>
          <Polyline points="20 6 9 17 4 12" {...strokeProps} />
        </Svg>
      );
    case 'storage':
      return (
        <Svg {...props}>
          <Rect x="3" y="4" width="18" height="6" rx="2" {...strokeProps} />
          <Rect x="3" y="14" width="18" height="6" rx="2" {...strokeProps} />
          <Circle cx="7.5" cy="7" r="1" fill={color} />
          <Circle cx="7.5" cy="17" r="1" fill={color} />
        </Svg>
      );
    case 'speed':
      return (
        <Svg {...props}>
          <Path d="M12 14l4-4" {...strokeProps} />
          <Path d="M3.34 19a10 10 0 1 1 17.32 0" {...strokeProps} />
        </Svg>
      );
    default:
      return (
        <Svg {...props}>
          <Circle cx="12" cy="12" r="8" {...strokeProps} />
        </Svg>
      );
  }
}
