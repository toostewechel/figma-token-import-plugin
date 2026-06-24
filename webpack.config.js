const HtmlWebpackPlugin = require('html-webpack-plugin')
const HtmlInlineScriptPlugin = require('html-inline-script-webpack-plugin')
const TsconfigPathsPlugin = require('tsconfig-paths-webpack-plugin')
const path = require('path')
const webpack = require('webpack')

module.exports = (env, argv) => ({
    mode: argv.mode === 'production' ? 'production' : 'development',
    devtool: argv.mode === 'production' ? false : 'inline-source-map',
    entry: {
        ui: './src/ui/ui.tsx',
        plugin: './src/plugin.ts'
    },
    module: {
        rules: [
            { test: /\.tsx?$/, use: 'ts-loader', exclude: /node_modules/ },
            // Down-level dependency JS (e.g. culori's ES2018 object spread) to ES2015.
            // The Figma plugin sandbox parses at ~ES2017; ts-loader skips node_modules
            // and terser does not transpile syntax, so untranspiled deps crash the sandbox
            // with "Syntax error: Unexpected token ...". This transpiles them to match.
            { test: /\.js$/, include: /node_modules/, loader: 'esbuild-loader', options: { target: 'es2015' } },
            { test: /\.css$/, use: ['style-loader', 'css-loader'] },
            { test: /\.(png|jpg|gif|webp|svg|zip)$/, type: 'asset/inline' }
        ]
    },
    resolve: {
        extensions: ['.tsx', '.ts', '.jsx', '.js'],
        plugins: [new TsconfigPathsPlugin({})]
    },
    output: {
        filename: '[name].js',
        path: path.resolve(__dirname, 'dist')
    },
    plugins: [
        new webpack.DefinePlugin({ global: {} }),
        new HtmlWebpackPlugin({
            inject: 'body',
            template: './src/ui/ui.html',
            filename: 'ui.html',
            chunks: ['ui']
        }),
        new HtmlInlineScriptPlugin({ scriptMatchPattern: [/ui/] })
    ]
})
