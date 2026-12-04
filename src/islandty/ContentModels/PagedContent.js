import { promises as fs } from 'fs';
import path from 'path';
import DefaultContentModel from './default.js';
import { getChildContent, generateIiifMetadata } from '../../_data/islandtyHelpers.js';
import readCSV from '../../_data/readCSV.js';
import { readImage } from '@alxp/biiif/Jp2.js';
import dotenv from 'dotenv';
if (process.env.NODE_ENV !== 'test') {
  dotenv.config();
}
import sharp from 'sharp';


class PagedContentModel extends DefaultContentModel {
  async ingest(item, inputMediaPath, outputDir) {
    console.log("Processing paged content model ingest");

    try {
      // Get child pages first
      const { items: allItems } = await readCSV();
      const pages = getChildContent(Object.values(allItems), item.id);

      const filesMap = super.buildFilesList(item, inputMediaPath, outputDir);
      await this.addPageFiles(filesMap, pages, inputMediaPath);
      const resultMap = await this.storageHandler.copyFiles(item, filesMap, inputMediaPath, outputDir);


      const iiifPath = path.join(
        process.env.outputDir,
        process.env.contentPath,
        item.id,
        'iiif'
      );

      if (pages.length > 0) {
        const needsIIIF = await this.checkIIIFNeeds(item, pages, iiifPath);

        if (needsIIIF) {
          await this.createIIIFStructure(item, pages, resultMap, inputMediaPath, iiifPath);
          await this.processIIIFDerivatives(item, iiifPath);
          await this.storeIIIFState(item, iiifPath);
        }
      }
      await this.updateFilePaths(item, resultMap);
    } catch (err) {
      throw new Error(`Paged content ingestion failed: ${err.message}`);
    }
    finally {
      this.storageHandler.cleanup();
    }

  }

  async addPageFiles(filesMap, pages, inputMediaPath) {


    for (const [index, page] of pages.entries()) {
      if (page.file) {

        const fileName = `pages/${index.toString().padStart(4, '0')}_${path.basename(page.file)}`;


        filesMap[page.file] = fileName;
        // Add hOCR file if exists
        const hocrFile = await this.findHocrFile(page, inputMediaPath);
        if (hocrFile) {
          const hocrBaseName = path.basename(hocrFile);
          const hocrFileName = `pages/${index.toString().padStart(4, '0')}_${hocrBaseName}`;
          // findHocrFile returns a resolvable path, but copyFiles re-joins
          // inputMediaPath onto every relative key. Store it relative, the way
          // page.file above is, or the prefix is applied twice. That doubling
          // is invisible when inputMediaPath starts with '../' (path.join
          // normalises the duplicate away) and breaks when it starts with './'.
          filesMap[path.relative(inputMediaPath, hocrFile)] = hocrFileName;
        }
      }
    }
  }

  async checkIIIFNeeds(item, pages, iiifPath) {
    if (!this.storageHandler.isOCFL()) return true;

    try {
      const version = await this.getLatestOcflVersion(item.id);
      const iiifVersionFile = path.join(iiifPath, '.ocfl-version');

      try {
        const storedVersion = await fs.readFile(iiifVersionFile, 'utf8');
        return storedVersion.trim() !== version;
      } catch {
        return true; // Version file missing
      }
    } catch (error) {
      console.error('Error checking IIIF needs:', error);
      return true; // Force rebuild on error
    }
  }

  async storeIIIFState(item, iiifPath) {
    if (this.storageHandler.isOCFL()) {
      const object = this.storageHandler.storage.object(item.id);
      const inventory = await object.getInventory();
      await fs.writeFile(path.join(iiifPath, '.ocfl-version'), inventory.head);
    }
  }

  async createIIIFStructure(item, pages, filesMap, inputMediaPath, iiifPath) {
    for (const [index, page] of pages.entries()) {
      if (!page.file) continue
      const baseName = path.basename(page.file, path.extname(page.file));
      const underscoredDir = `_${baseName}`;
      const iiifPageDir = path.join(iiifPath, underscoredDir);

      await fs.mkdir(iiifPageDir, { recursive: true });

      // Handle main image file
      const sourcePath = filesMap[page.file]['actualSrc'];


      const destPath = path.join(iiifPageDir, path.basename(page.file));
      await fs.copyFile(sourcePath, destPath);

      // Handle hOCR file
      const hocrFile = await this.findHocrFile(page, inputMediaPath);
      if (hocrFile) {
        let hocrSource;
        if (this.storageHandler.isOCFL()) {
          const version = await this.getLatestOcflVersion(item.id);
          const ocflContentPath = path.join(
            process.env.outputDir,
            'ocfl-files',
            item.id,
            version,
            'content'
          );
          hocrSource = path.join(
            ocflContentPath,
            'pages',
            `${index.toString().padStart(4, '0')}_${path.basename(hocrFile)}`
          );
        } else {
          hocrSource = hocrFile;
        }

        const hocrDest = path.join(iiifPageDir, path.basename(hocrFile));
        await fs.copyFile(hocrSource, hocrDest);
      }
    }
  }

  async getLatestOcflVersion(objectId) {
    if (!this.storageHandler.isOCFL()) return 'v1'; // Dummy version for FS

    try {
      const object = this.storageHandler.storage.object(objectId);
      const inventory = await object.getInventory();
      return inventory.head;
    } catch (error) {
      return 'v1';
    }
  }

  async storeIIIFState(item, iiifPath) {
    if (this.storageHandler.isOCFL()) {
      // Only write version file for OCFL
      try {
        const version = await this.getLatestOcflVersion(item.id);
        await fs.writeFile(path.join(iiifPath, '.ocfl-version'), version);
      } catch (error) {
        console.error('Error storing IIIF state:', error);
      }
    }
  }

  async findHocrFile(page, inputMediaPath) {
    if (page.hocr) return path.join(inputMediaPath, page.hocr);

    // Check for implicit hOCR file
    const baseName = path.basename(page.file, path.extname(page.file));
    const potentialHocrFile = path.join(
      path.dirname(path.join(inputMediaPath, page.file)),
      `${baseName}.hocr`
    );

    try {
      await fs.access(potentialHocrFile);
      return potentialHocrFile;
    } catch {
      return null;
    }
  }

  async processIIIFDerivatives(item, iiifPath) {
  try {
    const { build: buildIiif } = await import('@alxp/biiif');

    // Generate IIIF metadata using helper function
    generateIiifMetadata(item, iiifPath);

    // Build IIIF manifest
    const prefix = process.env.pathPrefix || '/';
    const iiifOptions = new URL(
      path.join(prefix, process.env.contentPath, item.id, 'iiif'),
      process.env.serverHost
    ).toString();

    await buildIiif(iiifPath, iiifOptions);

    await this.enhanceThumbnails(iiifPath);

    // Store IIIF manifest path in frontmatter
    item.iiifManifest = path.join('iiif', 'manifest.json');

  } catch (err) {
    console.error('IIIF processing failed:', err);
    throw err;
  }
}

  async enhanceThumbnails(iiifPath) {
    const manifestPath = path.join(iiifPath, 'index.json');
    const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));

    const THUMB_WIDTH = 200;
    const iiifRoot = path.resolve(iiifPath);

    // Manifest IDs are public URLs, so they can carry the serverHost base
    // path (e.g. pathPrefix) that is not part of the filesystem layout.
    // Resolve them against the IIIF directory itself instead of outputDir.
    const resolveLocalImagePath = (url) => {
      let pathname;
      try {
        pathname = decodeURIComponent(new URL(url).pathname);
      } catch {
        return null;
      }

      const marker = '/iiif/';
      const markerIndex = pathname.lastIndexOf(marker);
      if (markerIndex === -1) return null;

      const resolved = path.resolve(
        iiifRoot,
        pathname.slice(markerIndex + marker.length),
      );
      return resolved.startsWith(`${iiifRoot}${path.sep}`) ? resolved : null;
    };

    for (const canvas of manifest.items) {
      if (!canvas.thumbnail || !canvas.thumbnail.length) continue;

      const body = canvas.items?.[0]?.items?.[0]?.body;
      if (!body || !body.id || body.type !== 'Image') continue;

      try {
        const sourcePath = resolveLocalImagePath(body.id);
        const thumbPath = resolveLocalImagePath(canvas.thumbnail[0].id);

        if (!sourcePath || !thumbPath) {
          console.warn(`Could not resolve thumbnail paths for canvas ${canvas.id}`);
          continue;
        }

        if (!(await fs.stat(sourcePath).catch(() => false))) {
          console.warn(`Source image not found: ${sourcePath}`);
          continue;
        }

        // readImage uses biiif's native-or-WASM JP2 decoder, so thumbnails
        // still work when sharp is the stock prebuilt binary without OpenJPEG.
        const image = await readImage(sourcePath);
        await image
          .resize({ width: THUMB_WIDTH, withoutEnlargement: true })
          .toFormat('jpeg')
          .toFile(thumbPath);

        const { width, height } = await sharp(thumbPath).metadata();

        canvas.thumbnail[0].width = width;
        canvas.thumbnail[0].height = height;
        canvas.thumbnail[0].format = 'image/jpeg';

        console.log(`Enhanced thumbnail: ${path.basename(thumbPath)} (${width}x${height})`);
      } catch (err) {
        console.warn(`Failed to enhance thumbnail for canvas ${canvas.id}: ${err.message}`);
      }
    }

    await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2));
    console.log('Updated manifest with thumbnail dimensions');
  }

  async updateFilePaths(item, filesMap) {

    if (item.iiifManifest) {
      item.iiifManifest = path.join(
        process.env.contentPath,
        item.id,
        'iiif',
        'manifest.json'
      );
    }

    // Add direct link to IIIF manifest
    item.iiif_manifest_url = `${process.env.serverHost}/${item.iiifManifest}`;
  item.extracted}
}

export default PagedContentModel;
