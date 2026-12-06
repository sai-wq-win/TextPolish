export type CitationStyleId = 'apa' | 'mla' | 'harvard' | 'ieee' | 'chicago';

export const EN_US_LOCALE_XML = `<?xml version="1.0" encoding="utf-8"?>
<locale xmlns="http://purl.org/net/xbiblio/csl" version="1.0" xml:lang="en-US">
  <style-options punctuation-in-quote="false"/>
  <terms>
    <term name="open-quote">“</term>
    <term name="close-quote">”</term>
    <term name="open-inner-quote">‘</term>
    <term name="close-inner-quote">’</term>
    <term name="and">and</term>
    <term name="and" form="symbol">&amp;</term>
    <term name="et-al">et al.</term>
    <term name="in">In</term>
    <term name="no date" form="short">n.d.</term>
    <term name="page" form="short"><single>p.</single><multiple>pp.</multiple></term>
    <term name="volume" form="short">vol.</term>
    <term name="issue" form="short">no.</term>
    <term name="editor" form="short"><single>Ed.</single><multiple>Eds.</multiple></term>
  </terms>
</locale>`;

export const CSL_STYLES: Record<CitationStyleId, { label: string; xml: string }> = {
  apa: {
    label: 'APA 7',
    xml: `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0" default-locale="en-US">
  <info><title>APA 7 (Compact)</title><id>textpolish-apa-7</id></info>
  <macro name="author">
    <names variable="author">
      <name name-as-sort-order="all" and="symbol" initialize-with=". " delimiter=", " delimiter-precedes-last="always"/>
      <substitute><names variable="editor"/><text variable="title"/></substitute>
    </names>
  </macro>
  <macro name="issued">
    <choose>
      <if variable="issued">
        <date variable="issued" prefix="(" suffix=")">
          <date-part name="year"/>
        </date>
      </if>
      <else>
        <text term="no date" form="short" prefix="(" suffix=")"/>
      </else>
    </choose>
  </macro>
  <citation><layout prefix="(" suffix=")" delimiter="; "><text macro="author"/><text macro="issued"/></layout></citation>
  <bibliography hanging-indent="true">
    <sort><key macro="author"/><key variable="issued"/></sort>
    <layout>
      <group delimiter=" ">
        <group delimiter=" " suffix=".">
          <text macro="author" suffix="."/>
          <text macro="issued" suffix="."/>
          <text variable="title" suffix="."/>
          <group delimiter=", ">
            <text variable="container-title" font-style="italic"/>
            <group>
              <text variable="volume" font-style="italic"/>
              <text variable="issue" prefix="(" suffix=")"/>
            </group>
            <text variable="page"/>
          </group>
          <text variable="publisher"/>
        </group>
        <choose>
          <if variable="DOI"><text variable="DOI" prefix="https://doi.org/"/></if>
          <else-if variable="URL"><text variable="URL"/></else-if>
        </choose>
      </group>
    </layout>
  </bibliography>
</style>`
  },
  mla: {
    label: 'MLA 9',
    xml: `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0" default-locale="en-US">
  <info><title>MLA 9 (Compact)</title><id>textpolish-mla-9</id></info>
  <macro name="author">
    <names variable="author">
      <name name-as-sort-order="first" and="text" delimiter=", " delimiter-precedes-last="always"/>
      <substitute><names variable="editor"/></substitute>
    </names>
  </macro>
  <citation><layout prefix="(" suffix=")"><text macro="author"/></layout></citation>
  <bibliography hanging-indent="true">
    <sort><key macro="author"/><key variable="title"/></sort>
    <layout suffix=".">
      <group delimiter=". ">
        <text macro="author"/>
        <text variable="title" quotes="true"/>
        <group delimiter=", ">
          <text variable="container-title" font-style="italic"/>
          <text variable="volume" prefix="vol. "/>
          <text variable="issue" prefix="no. "/>
          <text variable="publisher"/>
          <date variable="issued"><date-part name="year"/></date>
          <text variable="page" prefix="pp. "/>
        </group>
        <choose>
          <if variable="DOI"><text variable="DOI" prefix="https://doi.org/"/></if>
          <else-if variable="URL"><text variable="URL"/></else-if>
        </choose>
      </group>
    </layout>
  </bibliography>
</style>`
  },
  harvard: {
    label: 'Harvard',
    xml: `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0" default-locale="en-US">
  <info><title>Harvard (Compact)</title><id>textpolish-harvard</id></info>
  <macro name="author">
    <names variable="author">
      <name name-as-sort-order="all" and="text" initialize-with="." delimiter=", "/>
      <substitute><names variable="editor"/><text variable="title"/></substitute>
    </names>
  </macro>
  <citation><layout prefix="(" suffix=")"><text macro="author"/></layout></citation>
  <bibliography hanging-indent="true">
    <sort><key macro="author"/><key variable="issued"/></sort>
    <layout suffix=".">
      <group delimiter=" ">
        <text macro="author"/>
        <date variable="issued" prefix="(" suffix=")"><date-part name="year"/></date>
        <group delimiter=", ">
          <text variable="title" quotes="true"/>
          <text variable="container-title" font-style="italic"/>
          <group><text variable="volume"/><text variable="issue" prefix="(" suffix=")"/></group>
          <text variable="page" prefix="pp. "/>
          <text variable="publisher"/>
          <choose>
            <if variable="DOI"><text variable="DOI" prefix="doi:"/></if>
            <else-if variable="URL"><text variable="URL"/></else-if>
          </choose>
        </group>
      </group>
    </layout>
  </bibliography>
</style>`
  },
  ieee: {
    label: 'IEEE',
    xml: `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0" default-locale="en-US">
  <info><title>IEEE (Compact)</title><id>textpolish-ieee</id></info>
  <macro name="author">
    <names variable="author">
      <name and="text" initialize-with=". " delimiter=", "/>
      <substitute><names variable="editor"/></substitute>
    </names>
  </macro>
  <citation><layout prefix="[" suffix="]"><text variable="citation-number"/></layout></citation>
  <bibliography second-field-align="flush">
    <layout suffix=".">
      <text variable="citation-number" prefix="[" suffix="] "/>
      <group delimiter=", ">
        <text macro="author"/>
        <text variable="title" quotes="true"/>
        <text variable="container-title" font-style="italic"/>
        <text variable="volume" prefix="vol. "/>
        <text variable="issue" prefix="no. "/>
        <text variable="page" prefix="pp. "/>
        <text variable="publisher"/>
        <date variable="issued"><date-part name="year"/></date>
        <choose>
          <if variable="DOI"><text variable="DOI" prefix="doi: "/></if>
          <else-if variable="URL"><text variable="URL"/></else-if>
        </choose>
      </group>
    </layout>
  </bibliography>
</style>`
  },
  chicago: {
    label: 'Chicago (Author-Date)',
    xml: `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0" default-locale="en-US">
  <info><title>Chicago Author-Date (Compact)</title><id>textpolish-chicago-ad</id></info>
  <macro name="author">
    <names variable="author">
      <name name-as-sort-order="first" and="text" delimiter=", " delimiter-precedes-last="always"/>
      <substitute><names variable="editor"/></substitute>
    </names>
  </macro>
  <citation><layout prefix="(" suffix=")"><text macro="author"/></layout></citation>
  <bibliography hanging-indent="true">
    <sort><key macro="author"/><key variable="issued"/></sort>
    <layout suffix=".">
      <group delimiter=". ">
        <text macro="author"/>
        <date variable="issued"><date-part name="year"/></date>
        <text variable="title" quotes="true"/>
        <group delimiter=" ">
          <text variable="container-title" font-style="italic"/>
          <group>
            <text variable="volume"/>
            <text variable="issue" prefix=" (" suffix=")"/>
            <text variable="page" prefix=": "/>
          </group>
        </group>
        <text variable="publisher"/>
        <choose>
          <if variable="DOI"><text variable="DOI" prefix="https://doi.org/"/></if>
          <else-if variable="URL"><text variable="URL"/></else-if>
        </choose>
      </group>
    </layout>
  </bibliography>
</style>`
  }
};
