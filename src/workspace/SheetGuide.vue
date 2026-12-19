<template>
  <svg class="sheet-guide" viewBox="0 0 360 112" role="img"
       aria-label="Use a UTF-8 CSV or the first sheet of an XLSX workbook. Put column names in the first row.">
    <g fill="white" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round">
      <!-- Delimited text file -->
      <path d="M12 9H53L68 24V79H12Z"/>
      <path d="M53 9V24H68" fill="currentColor"/>
      <path d="M22 30H43M22 39H58M22 48H58"/>
      <path d="M18 57H62V73H18Z" fill="currentColor"/>
      <!-- The front worksheet is the selected sheet. -->
      <path d="M133 21V9H190V65H178M127 27V15H184V71H172"/>
      <path d="M121 21H178V79H121Z"/>
      <path d="M129 30H170V50H129ZM129 40H170M142 30V50M156 30V50"/>
      <path d="M127 57H172V73H127Z" fill="currentColor"/>
      <path d="M205 45H237M229 37L237 45L229 53" fill="none" stroke-width="2"/>
      <!-- One header row, then one record per row. -->
      <path d="M257 13H353V76H257Z"/>
      <path d="M257 13H353V32H257Z" fill="currentColor"/>
      <path d="M283 32V76M257 47H353M257 62H353"/>
      <path d="M283 13V32" stroke="white"/>
      <path d="M267 39H273M267 54H273M267 69H273M292 39H341M292 54H323M292 69H333"/>
    </g>
    <g text-anchor="middle" fill="white" font-size="12" font-weight="bold">
      <text x="40" y="69">CSV</text><text x="149" y="69">XLSX</text>
      <text x="270" y="27">ID</text><text x="318" y="27">Text</text>
    </g>
    <g text-anchor="middle" fill="currentColor" font-size="14">
      <text x="94" y="49" font-style="italic">or</text>
      <text x="40" y="102">UTF-8</text>
      <text x="150" y="102">First sheet</text>
      <text x="305" y="102">Header row</text>
    </g>
  </svg>
</template>
