import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

export default function BrandLogo({ size = 84, primary = '#E50914', secondary = '#FF2A36' }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 108 108" fill="none">
      {/* Hairline cinema frame */}
      <Rect x="10" y="10" width="88" height="88" stroke="#22222C" strokeWidth="1.5" />
      {/* Bottom crimson rail */}
      <Path d="M10,94h88v4h-88z" fill={primary} />
      {/* Sharp viewfinder brackets */}
      <Path d="M20,20h14v3h-11v11h-3z" fill={primary} />
      <Path d="M88,20v14h-3v-11h-11v-3z" fill={primary} />
      <Path d="M20,88v-14h3v11h11v3z" fill={primary} />
      <Path d="M88,88h-14v-3h11v-11h3z" fill={primary} />
      {/* Sharp K vertical pillar */}
      <Path d="M33,27h10.5v54h-10.5z" fill={primary} />
      {/* Upper blade */}
      <Path d="M43.5,51L70.5,27h12L52,55z" fill={secondary} />
      {/* Lower blade */}
      <Path d="M43.5,56l8.5,-3l30.5,28h-12z" fill={primary} />
      {/* White inner play prism */}
      <Path d="M56.5,47.5L71,54L56.5,60.5z" fill="#FFFFFF" />
    </Svg>
  );
}
