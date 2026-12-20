<script setup lang="ts">
defineProps<{ catalogue?: boolean }>();
</script>

<template>
  <svg class="sheet-guide" viewBox="0 0 442 88" role="img"
       :aria-label="catalogue
         ? 'Example CSV or XLSX with a Name and Year for each record.'
         : 'Example CSV or XLSX with a single column named Text and one comment per row.'">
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
      <path d="M248 9H438V79H248Z"/>
      <path d="M248 9H438V31H248Z" fill="currentColor"/>
      <path d="M248 55H438"/>
      <path v-if="catalogue" d="M381 31V79"/>
    </g>
    <g text-anchor="middle" fill="white" font-size="12" font-weight="bold">
      <text x="40" y="69">CSV</text><text x="149" y="69">XLSX</text>
      <template v-if="catalogue">
        <text x="315" y="24">Name</text><text x="409" y="24">Year</text>
      </template>
      <text v-else x="343" y="24">Text</text>
    </g>
    <g fill="currentColor" font-size="13">
      <text x="94" y="49" text-anchor="middle" font-style="italic">or</text>
      <template v-if="catalogue">
        <text x="255" y="47">Kiruna Church</text><text x="409" y="47" text-anchor="middle">2025</text>
        <text x="255" y="71">City Hall</text><text x="409" y="71" text-anchor="middle">2018</text>
      </template>
      <template v-else>
        <text x="255" y="47">I am from Politecnico di Torino.</text>
        <text x="255" y="71">I miss my street.</text>
      </template>
    </g>
  </svg>
</template>
