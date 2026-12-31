/**
 * Copyright (c) 2017-present, Wonday (@wonday.org)
 * All rights reserved.
 *
 * This source code is licensed under the MIT-style license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';
import React, {Component} from 'react';
import {Platform, View, StyleSheet} from 'react-native';
import {ViewPropTypes} from 'deprecated-react-native-prop-types';
import PropTypes from 'prop-types';

import PdfManager from './PdfManager';
import PdfPageView from './PdfPageView';
import DoubleTapView from './DoubleTapView';
import PinchZoomView from './PinchZoomView';
import PdfViewFlatList from './PdfViewFlatList';

const MIN_SCALE = 1;
const MAX_SCALE = 3;

const VIEWABILITYCONFIG = {minimumViewTime: 500, itemVisiblePercentThreshold: 10, waitForInteraction: false};

export default class PdfView extends Component {

    static propTypes = {
        ...ViewPropTypes,
        path: PropTypes.string,
        password: PropTypes.string,
        scale: PropTypes.number,
        minScale: PropTypes.number,
        maxScale: PropTypes.number,
        spacing: PropTypes.number,
        fitPolicy: PropTypes.number,
        horizontal: PropTypes.bool,
        page: PropTypes.number,
        currentPage: PropTypes.number,
        singlePage: PropTypes.bool,
        onPageSingleTap: PropTypes.func,
        onScaleChanged: PropTypes.func,
        showsHorizontalScrollIndicator: PropTypes.bool,
        showsVerticalScrollIndicator: PropTypes.bool,
        enableAnnotationRendering: PropTypes.bool,
        renderPageOverlay: PropTypes.func,
        customFlatListWrapper: PropTypes.func,
    };

    static defaultProps = {
        path: "",
        password: "",
        scale: 1,
        minScale: MIN_SCALE,
        maxScale: MAX_SCALE,
        spacing: 10,
        style: {},
        progressContainerStyle: {},
        fitPolicy: 2,
        horizontal: false,
        centerContent: false,
        page: 1,
        currentPage: -1,
        enablePaging: false,
        singlePage: false,
        onPageSingleTap: (page, x, y) => {
        },
        onScaleChanged: (scale) => {
        },
        showsHorizontalScrollIndicator: true,
        showsVerticalScrollIndicator: true,
        enableAnnotationRendering: true,
        renderPageOverlay: undefined,
        customFlatListWrapper: undefined,
    };

    constructor(props) {

        super(props);
        this.state = {
            pdfLoaded: false,
            fileNo: -1,
            numberOfPages: 0,
            page: -1,
            pageAspectRate: 0.5,
            pdfPageSize: {width: 0, height: 0},
            contentContainerSize: {width: 0, height: 0},
            scale: this.props.scale,
            contentOffset: {x: 0, y: 0},
            newContentOffset: {x: 0, y: 0},
        };

        this._flatList = null;
        this._scaleTimer = null;
        this._scrollTimer = null;
        this._mounted = false;
        this._pendingPage = this.props.page;

    }

    componentDidMount() {
        this._mounted = true;
        PdfManager.loadFile(this.props.path, this.props.password)
            .then((pdfInfo) => {
                if (this._mounted) {
                    // FlatList may act on a later nonzero initialScrollIndex. Freeze it before
                    // mounting the list so a page echoed by the parent cannot move it.
                    this._initialPage = this._pendingPage;
                    const fileNo = pdfInfo[0];
                    const numberOfPages = pdfInfo[1];
                    const width = pdfInfo[2];
                    const height = pdfInfo[3];
                    const pageAspectRatio = height === 0 ? 1 : width / height;

                    this.setState({
                        pdfLoaded: true,
                        fileNo,
                        numberOfPages,
                        pageAspectRate: pageAspectRatio,
                        pdfPageSize: {width, height},
                        centerContent: numberOfPages > 1 ? false : true
                    }, this._flushPendingPage);
                    if (this.props.onLoadComplete) {
                        this.props.onLoadComplete(numberOfPages, this.props.path, {width, height});
                    }
                }

            })
            .catch((error) => {
                this.props.onError(error);
            });
    }

    componentDidUpdate(prevProps) {

        if (this.props.scale !== this.state.scale) {
            this._onScaleChanged({
                scale: this.props.scale / this.state.scale,
                pageX: this.state.contentContainerSize.width / 2,
                pageY: this.state.contentContainerSize.height / 2
            });
        }

        const pageRequested = this.props.page !== prevProps.page && this.props.page !== this._reportedPage;
        if (this.props.horizontal !== prevProps.horizontal || pageRequested) {
            this.setPage(this.props.page);
        }

    }

    // Keep the latest request until both the document and list are ready.
    setPage = (page) => {
        if (!Number.isInteger(page)) {
            throw new Error('Specified pageNumber is not a finite integer');
        }
        this._pendingPage = page;
        this._flushPendingPage();
    };

    _pageIndex = (page) => {
        if (this.props.singlePage || this.state.numberOfPages < 1) return 0;
        const requestedPage = Number.isInteger(page) ? page : 1;
        return Math.max(0, Math.min(requestedPage - 1, this.state.numberOfPages - 1));
    };

    _canNavigate = () => this._mounted && this.state.pdfLoaded &&
        this.state.numberOfPages > 0 && this._flatList && this._pendingPage !== null &&
        this.state.contentContainerSize.width > 0 && this.state.contentContainerSize.height > 0;

    _flushPendingPage = () => {
        clearTimeout(this._scrollTimer);
        if (!this._canNavigate()) return;

        this._scrollTimer = setTimeout(() => {
            if (!this._canNavigate()) return;
            const index = this._pageIndex(this._pendingPage);
            this._pendingPage = null;
            this._flatList.scrollToIndex({animated: false, index});
        }, 200);
    };

    componentWillUnmount() {
        this._mounted = false;
        this._pendingPage = null;
        clearTimeout(this._scaleTimer);
        clearTimeout(this._scrollTimer);
        const id = this.state.fileNo;
        if (typeof id === 'number' && id >= 0) {
            try {
                PdfManager.closeFile(id);
            } catch (e) {
                // ignore
            }
        }
    }

    _keyExtractor = (item, index) => "pdf-page-" + index;

    _getPageWidth = () => {

        let fitPolicy = this.props.fitPolicy;

        // if only one page, show whole page in center
        if (this.state.numberOfPages === 1 || this.props.singlePage) {
            fitPolicy = 2;
        }


        switch (fitPolicy) {
            case 0:  //fit width
                return this.state.contentContainerSize.width * this.state.scale;
            case 1:  //fit height
                return this.state.contentContainerSize.height * this.state.pageAspectRate * this.state.scale;
            case 2: //fit both
            default: {
                if (this.state.contentContainerSize.width/this.state.contentContainerSize.height<this.state.pageAspectRate) {
                    return this.state.contentContainerSize.width * this.state.scale;
                } else {
                    return this.state.contentContainerSize.height * this.state.pageAspectRate * this.state.scale;
                }
            }
        }

    };

    _getPageHeight = () => {

        let fitPolicy = this.props.fitPolicy;

        // if only one page, show whole page in center
        if (this.state.numberOfPages === 1 || this.props.singlePage) {
            fitPolicy = 2;
        }

        switch (fitPolicy) {
            case 0: //fit width
                return this.state.contentContainerSize.width * (1 / this.state.pageAspectRate) * this.state.scale;
            case 1: //fit height
                return this.state.contentContainerSize.height * this.state.scale;
            case 2: //fit both
            default: {
                if (this.state.contentContainerSize.width/this.state.contentContainerSize.height<this.state.pageAspectRate) {
                    return this.state.contentContainerSize.width * (1 / this.state.pageAspectRate) * this.state.scale;
                } else {
                    return this.state.contentContainerSize.height * this.state.scale;
                }
            }
        }

    };

    _renderSeparator = () => (
        <View style={this.props.horizontal ? {
            width: this.props.spacing * this.state.scale,
            backgroundColor: 'transparent'
        } : {
            height: this.props.spacing * this.state.scale,
            backgroundColor: 'transparent'
        }}/>
    );

    _onItemSingleTap = (index, x, y) => {

        this.props.onPageSingleTap(index + 1, x, y);

    };

    _onItemDoubleTap = (index) => {

        if (this.state.scale >= this.props.maxScale) {
            this._onScaleChanged({
                scale: 1 / this.state.scale,
                pageX: this.state.contentContainerSize.width / 2,
                pageY: this.state.contentContainerSize.height / 2
            });
        } else {
            this._onScaleChanged({
                scale: 1.2,
                pageX: this.state.contentContainerSize.width / 2,
                pageY: this.state.contentContainerSize.height / 2
            });
        }

    };

    _onScaleChanged = (pinchInfo) => {

        let newScale = pinchInfo.scale * this.state.scale;
        newScale = newScale > this.props.maxScale ? this.props.maxScale : newScale;
        newScale = newScale < this.props.minScale ? this.props.minScale : newScale;
        let newContentOffset = {
            x: (this.state.contentOffset.x + pinchInfo.pageX) * (newScale / this.state.scale) - pinchInfo.pageX,
            y: (this.state.contentOffset.y + pinchInfo.pageY) * (newScale / this.state.scale) - pinchInfo.pageY
        }
        this.setState({scale: newScale, newContentOffset: newContentOffset});
        this.props.onScaleChanged(newScale);

    };

    _renderItem = ({item, index}) => {
        const pageWidth = this._getPageWidth();
        const pageHeight = this._getPageHeight();
        const pageNumber = item.key + 1;

        const pageView = (
            <PdfPageView
                accessible={true}
                key={`pdf-page-${pageNumber}`}
                fileNo={this.state.fileNo}
                page={pageNumber}
                width={pageWidth}
                height={pageHeight}
                {...(Platform.OS === 'ios'
                    ? {enableAnnotationRendering: this.props.enableAnnotationRendering}
                    : undefined)}
            />
        );

        const overlayView = this.props.renderPageOverlay ? (
            <View
                pointerEvents={this.props.enableDoubleTapZoom === false ? 'auto' : 'box-none'}
                style={{position: 'absolute', left: 0, top: 0, width: pageWidth, height: pageHeight}}
            >
                {this.props.renderPageOverlay({ width: pageWidth, height: pageHeight, page: pageNumber })}
            </View>
        ) : null;

        if (this.props.singlePage) {
            return (
                <View style={{flexDirection: this.props.horizontal ? 'row' : 'column'}}>
                    <View style={{width: pageWidth, height: pageHeight}}>
                        {pageView}
                        {overlayView}
                    </View>
                </View>
            );
        }

        return (
            <DoubleTapView
                style={{flexDirection: this.props.horizontal ? 'row' : 'column'}}
                onSingleTap={(x, y) => {
                    this._onItemSingleTap(index, x, y);
                }}
                onDoubleTap={() => {
                    this._onItemDoubleTap(index);
                }}
            >
                <View style={{width: pageWidth, height: pageHeight}}>
                    {pageView}
                    {overlayView}
                </View>
                {(index !== this.state.numberOfPages - 1) && this._renderSeparator()}
            </DoubleTapView>
        );

    };

    _onViewableItemsChanged = (viewableInfo) => {

        for (let i = 0; i < viewableInfo.viewableItems.length; i++) {
            this._onPageChanged(viewableInfo.viewableItems[i].index + 1, this.state.numberOfPages);
            if (viewableInfo.viewableItems.length + viewableInfo.viewableItems[0].index < this.state.numberOfPages) break;
        }

    };

    _onPageChanged = (page, numberOfPages) => {
        if (this.props.onPageChanged && this._reportedPage !== page) {
            this._reportedPage = page;
            this.props.onPageChanged(page, numberOfPages);
        }
    };


    _getRef = (ref) => {
        this._flatList = ref;
        this._flushPendingPage();
    };

    _scrollToContentOffset = (x, y) => {
        if (!this._flatList) {
            return;
        }

        // customFlatListWrapper may return a FlatList implementation other than
        // PdfViewFlatList (for example react-native-gesture-handler's FlatList on
        // Android). Prefer shared FlatList/ScrollView APIs so wrapper refs do not
        // need to re-implement PdfViewFlatList.scrollToXY().
        if (typeof this._flatList.scrollToXY === 'function') {
            this._flatList.scrollToXY(x, y);
            return;
        }

        const scrollRef = typeof this._flatList.getNativeScrollRef === 'function'
            ? this._flatList.getNativeScrollRef()
            : (typeof this._flatList.getScrollResponder === 'function'
                ? this._flatList.getScrollResponder()
                : undefined);
        if (scrollRef && typeof scrollRef.scrollTo === 'function') {
            scrollRef.scrollTo({x, y, animated: false});
            return;
        }

        const offset = this.props.horizontal ? x : y;
        if (typeof this._flatList.scrollToOffset === 'function') {
            this._flatList.scrollToOffset({animated: false, offset});
        }
    };

    _getItemLayout = (data, index) => ({
        length: this.props.horizontal ? this._getPageWidth() : this._getPageHeight(),
        offset: ((this.props.horizontal ? this._getPageWidth() : this._getPageHeight()) + this.props.spacing * this.state.scale) * index,
        index
    });

    _onScroll = (e) => {
        this.setState({contentOffset: e.nativeEvent.contentOffset, newContentOffset: e.nativeEvent.contentOffset});
    };

    _onListContentSizeChange = (contentWidth, contentHeight) => {
        if (this.state.contentOffset.x != this.state.newContentOffset.x
            || this.state.contentOffset.y != this.state.newContentOffset.y) {
            this._scrollToContentOffset(this.state.newContentOffset.x, this.state.newContentOffset.y);
        }
    };

    _renderList = () => {
        let data = [];

        if (this.props.singlePage) {
            data[0] = {key: this.props.currentPage >= 0 ? this.props.currentPage : 0}
        } else {
            for (let i = 0; i < this.state.numberOfPages; i++) {
                data[i] = {key: i};
            }
        }

        const props = {
            ref: this._getRef,
            // PinchZoomView centers its children; keep the list viewport bounded
            // instead of allowing horizontal content to determine its width.
            style: [styles.list, this.props.style],
            pagingEnabled: this.props.enablePaging,
            horizontal: this.props.horizontal,
            data: data,
            renderItem: this._renderItem,
            keyExtractor: this._keyExtractor,
            windowSize: 3,
            getItemLayout: this._getItemLayout,
            maxToRenderPerBatch: 1,
            initialScrollIndex: this._pageIndex(this._initialPage),
            onViewableItemsChanged: this._onViewableItemsChanged,
            viewabilityConfig: VIEWABILITYCONFIG,
            onScroll: this._onScroll,
            onContentSizeChange: this._onListContentSizeChange,
            scrollEnabled: !this.props.singlePage,
        }

        if (this.props.customFlatListWrapper) {
            return this.props.customFlatListWrapper(props);
        }

        return (
            <PdfViewFlatList
                {...props}
            />
        );

    };

    _onLayout = (event) => {
        this.setState({
            contentContainerSize: {
                width: event.nativeEvent.layout.width,
                height: event.nativeEvent.layout.height
            }
        }, this._flushPendingPage);
    };

    _shouldEnablePinchZoom = () => {
        // Default multi-page rendering still supports pinch zoom. The exception is
        // customFlatListWrapper: wrappers such as RNGH FlatList install their own
        // gesture handlers, which can conflict with this outer PanResponder-based
        // PinchZoomView and lead to unreliable pinch events/crashes.
        return !this.props.singlePage && !this.props.customFlatListWrapper;
    };

    render() {
        const content = this.state.pdfLoaded && this._renderList();

        // singlePage already skipped pinch before; customFlatListWrapper now also
        // intentionally bypasses PinchZoomView so the wrapper can own gestures.
        if (!this._shouldEnablePinchZoom()) {
            return (
                <View
                    style={styles.container}
                    onLayout={this._onLayout}
                >
                    {content}
                </View>
            );
        }

        return (
            <PinchZoomView
                style={styles.container}
                onLayout={this._onLayout}
                onScaleChanged={this._onScaleChanged}
            >
                {content}
            </PinchZoomView>
        );
    }

}

const styles = StyleSheet.create({
    container: {
        flex: 1
    },
    list: {
        flex: 1,
        alignSelf: 'stretch'
    }
});
