const express = require('express');
const axios = require('axios');
const app = express();
const PORT = process.env.PORT || 3000;

// e-Stat API 設定
// 統計表ID: 「普通貿易統計 - 輸入 - 累計月次」
const STATS_DATA_ID = '0003411440';
// HSコード: キク類 (060314000)
const CHRYSANTHEMUM_HS_CODE = '060314000';

app.get('/imports', async (req, res) => {
    const { appId, year, month } = req.query;

    if (!appId) {
        return res.status(400).json({ error: 'appIdがありません。e-StatのアプリケーションIDを指定してください。' });
    }

    try {
        // 期間コードの作成 (YYYYMM 形式)
        const period = `${year}${month.padStart(2, '0')}`;

        // e-Stat API呼び出し (getStatsData)
        const url = `https://api.e-stat.go.jp/rest/3.0/app/json/getStatsData`;
        const response = await axios.get(url, {
            params: {
                appId: appId,
                statsDataId: STATS_DATA_ID,
                cdCat01: CHRYSANTHEMUM_HS_CODE,
                cdTime: period,
                metaGetFlg: 'Y',
                cntGetFlg: 'N'
            }
        });

        const data = response.data.GET_STATS_DATA;

        if (!data || data.RESULT.STATUS !== 0) {
            return res.status(500).json({
                error: 'e-Statからのデータ取得に失敗しました',
                details: data ? data.RESULT.ERROR_MSG : '不明なエラー'
            });
        }

        // データの整形ロジック
        const statValues = data.STATISTICAL_DATA.VALUE;
        const metaValues = data.STATISTICAL_DATA.CLASS_INF.CLASS_OBJ;

        // カテゴリコードを名称にマッピング（読みやすくするため）
        // cat01: 品目, cat02: 国, cat03: 単位
        const countryMap = {};
        const countryObj = metaValues.find(obj => obj['@id'] === 'cat02');
        if (countryObj && countryObj.CLASS) {
            const classArray = Array.isArray(countryObj.CLASS) ? countryObj.CLASS : [countryObj.CLASS];
            classArray.forEach(item => {
                countryMap[item['@code']] = item['@name'];
            });
        }

        const unitMap = {};
        const unitObj = metaValues.find(obj => obj['@id'] === 'cat03');
        if (unitObj && unitObj.CLASS) {
            const classArray = Array.isArray(unitObj.CLASS) ? unitObj.CLASS : [unitObj.CLASS];
            classArray.forEach(item => {
                unitMap[item['@code']] = item['@name'];
            });
        }

        const results = statValues.map(val => {
            return {
                country: countryMap[val['@cat02']] || val['@cat02'],
                type: unitMap[val['@cat03']] || val['@cat03'],
                value: parseFloat(val['$']),
                unit: val['@unit']
            };
        });

        // 国ごとにグループ化
        const grouped = {};
        results.forEach(r => {
            if (!grouped[r.country]) grouped[r.country] = {};
            grouped[r.country][r.type] = r.value;
        });

        const finalOutput = Object.entries(grouped).map(([country, values]) => ({
            country,
            quantity: values['数量'] || values['Quantity'] || 0,
            value_jpy: values['価額'] || values['Value'] || 0
        }));

        res.json({
            year,
            month,
            item: "キク類 (Chrysanthemums)",
            data: finalOutput
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'サーバーエラー', message: error.message });
    }
});

app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});
