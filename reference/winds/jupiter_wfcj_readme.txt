README file for WFCJ - Wide Field Coverage for Juno
MAST webpage: https://archive.stsci.edu/hlsp/wfcj/index.html
Refer to this HLSP with DOI: http://dx.doi.org/10.17909/T94T1H
Published dataset description: Wong et al. (2020), https://doi.org/10.3847/1538-4365/ab775f


## INTRODUCTION:

The Wide Field Coverage for Juno (WFCJ) program is synchronized with perijove
passes of the NASA Juno mission. The Juno spacecraft orbit is very eccentric,
allowing microwave and infrared scans of the atmosphere from a vantage point
inside the planet's intense radiation belts. Although Juno is equipped with a
visible wavelength public-outreach camera (JunoCam), the proximity to Jupiter
during the perijove passes means that Juno itself cannot obtain regional-scale
or global-scale imaging data to provide context for its own observations. The
WFCJ program fills this gap with WFC3/UVIS imaging data. Some perijoves are
covered by a single orbit of HST imaging ("snapshot" coverage), while other
perijoves have broader longitude coverage ("global" coverage). Observing
for two rotations allows the measurement of the speed of Jupiter's wind jets,
which vary with latitude: the zonal wind profile (ZWP).

Juno's first perijove passes happened when Jupiter was too close to the Sun to
be observed by Hubble. Perijove 3 (PJ3) was the first observable science pass,
featuring global coverage.


## DATA PRODUCTS:

Note: Each perijove has its own README file that contains information about the
global map production and observation details.  They can be found within each
perijove subdirectory.  This README file is intended as an overall README file
for the WFCJ HLSP.

The data are organized by sub-directory based on the perijove number they belong
to. Each HST file name begins with the same prefix: "hlsp_wfcj_hst_wfc3-uvis_".
Complementary 5-micron imaging data from the NIRI camera at Gemini North
Observatory are included for some perijoves, with file prefix
"hlsp_wfcj_gemini_niri_". The name of the planet is the next part of the
filename. Each epoch is differentiated by a calendar year and a letter, e.g.,
"jupiter-2016pj03" is for perijove 3 during 2016. The next part of the filename
includes the HST filter for that item, followed by a version number and the file
type extension. Current file type extensions are:

  _zwp.txt = Zonal wind profile (ASCII text format).
  
  _zwp.fits = Zonal wind profile (FITS table format).
  
  _globalmap.fits = Cylindrically-projected mosaic for the given filter, with
     limb darkening correction applied.
  
  _globalmap-medium.tif = Preview image (width x height ~ 900 x 450 px).
  
  _globalmap-small.tif = Preview image (width x height ~ 450 x 225 px).
  
  _globalmap.tif = Preview image.
  
  _nav.fits = Navigated single WFC3 image; FITS extensions give latitude,
     longitude, emission angle, and incidence angle for each pixel.
  
  _nav.jpg = Image preview, rotated to align Jupiter north up; overlays give
     information about the exposure and show Juno footprints (where visible).
  
  _reg.fits = Cylindrical map projection of a single WFC3 frame. FITS extensions
     give emission angle and incidence angle for each pixel; no limb-darkening
     correction has been applied. FITS keywords give latitude/longitude bounds
     of maps.

  _npole.fits, _*spole.fits = Polar mosaic map (e.g., *_rot1-npole.fits for
     north pole, *_rot2-spole.fits for south pole), or polar single frames
     (e.g., *_1211ut1601-spole.fits). Five FITS extensions give calibrated
     science data with limb darkening correction applied, latitude, longitude,
     emission angle, incident angle. For single frames, an additional sixth
     extension is present, containing calibrated science data with no
     limb-darkening correction.
  
  _npole.jpg, _*spole.jpg = Preview polar mosaic or single-frame map image,
     with Juno MWR footprints if relevant. Latitude/longitude grid is marked
     (width x height ~ 1024 x 1024 px).
  
  _npole-small.jpg, _spole-small.jpg = Smaller preview polar mosaic or
     single-frame map image (width x height ~ 325 x 325 px).

  _mosaic.fits = Cylindrically-projected mosaic of Gemini NIRI data. FITS
     extensions give averaged emission angle and incidence angle information,
     but image data in the main data extension (extension 0) have been corrected
     for limb darkening. Longitudinal domain may be global or sub-global.

  _mosaic.pdf = Printable map with overlays giving information about the
     observations and latitude/longitude axes.

  _mosaic.jpg = Preview map image (height ~1200 px).
   
  _mosaic-small.jpg = Preview map image (height ~325 px).
   
  _mosaic-mwr.pdf = Printable map with additional overlay showing Juno MWR
      footprints.
   
  _mosaic-mwr.jpg = Preview map image with Juno MWR footprints (height ~1200 px).
   
  _mosaic-mwr-small.jpg = Preview map image with Juno MWR footprints (height
      ~325 px).

  _readme.txt = Additional details and reference information for the data files,
      including important notes on photometric calibration. Processed data for
      PJs 3-22 were delivered to this HLSP collection prior to the release of
      the latest WFC3/UVIS time-dependent photometric calibration.


## PHOTOMETRY:

The units in most WFC3 HLSPs (_nav.fits, _reg.fits, _*pole.fits) are the same
as in pipeline-processed _drz.fits files: ELECTRONS/S or e-/sec (check the BUNIT
FITS header keyword). 

To convert from e-/sec to solar reflectivity units (I/F), simply multiply the
data by the value of the PHOTIF keyword in each file.

Epochs PJ22 and before use WFC3/UVIS photometric calibration that has now been
superseded, with values that may differ from current calibration by up to 2%.
Hopefully the HLSPs will be recalibrated in the future, but there is a workaround
in the meantime.

First, for a given hlsp data file, get the value of the hlsp PHOTFLAM keyword,
which was used in the calculation of the PHOTIF value.

Download the pipeline-processed data frame from the HST archive (the ROOTNAME
keyword could be useful). The pipeline-processed data will have a PHOTMODE
keyword ending with "MJD#" followed by a numerical date, corresponding to the
time-dependent photometry now used in the WFC3 pipeline. Unfortunately,
downloading the full datafile is the only obvious way to obtain the value of one
header keyword in the file: PHOTFLAM.

The adjustment factor will just be the ratio PHOTFLAM(pipeline) / PHOTFLAM(hlsp).
For example, if PHOTFLAM(pipeline) / PHOTFLAM(hlsp) = 1.01, then the hlsp data can
be used with an adjusted value of PHOTIF(hlsp) * 1.01 to convert the data to I/F
units.

Changes in the calibration are dominated by values in the IMPHTTAB reference
file. Other updated reference files may have additional small effects that are
not addressed by this workaround. This workaround is not applicable to
cylindrical map (_globalmap.fits) files that do not contain the PHOTFLAM keyword
in their metadata headers.

Gemini 5-micron maps have not been photometrically calibrated.
