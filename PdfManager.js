/**
 * Copyright (c) 2017-present, Wonday (@wonday.org)
 * All rights reserved.
 *
 * This source code is licensed under the MIT-style license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

const { NativeModules, Platform } = require('react-native');

const PdfManagerNative = NativeModules.PdfManager;

/**
 * Convert a decoded file path to the path to pass to native code.
 *
 * iOS native code percent-decodes every file path. Without this escape, a `%` in the filename makes
 * that decode return nil, which crashes PDFKit, or a path to a different file.
 *
 * Keep this while any installed build decodes the path in `PdfManager.mm` or `RNPDFPdfView.mm`.
 */
export const toNativePath = (path) =>
    Platform.OS === 'ios' && !path.startsWith('blob:') ? path.replace(/%/g, '%25') : path;

export default class PdfManager {

    static loadFile(path, password) {
        if (typeof path !== 'string') {
            throw new TypeError('path must be a valid string.');
        }

        if (password === undefined) {
            password = "";
        }

        return PdfManagerNative.loadFile(toNativePath(path), password);
    }

    static closeFile(id) {
        if (typeof id !== 'number') {
            throw new TypeError('id must be a number.');
        }
        if (PdfManagerNative.closeFile) {
            return PdfManagerNative.closeFile(id);
        }
        return Promise.resolve();
    }
}
