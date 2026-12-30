# Shinkansen satisfaction predictor
A static web app version of `shinkansen.py`. Training runs in your browser; no data is uploaded.

The files in `sample/` are synthetic demonstration data, not the competition data. Accuracy on them says nothing about real performance.

## Publish on GitHub Pages
1. Unzip, then upload the files to the root of a repository.
2. In Settings > Pages, choose "Deploy from a branch", `main`, `/ (root)`.

To test locally: `python -m http.server`, then open http://localhost:8000.

## Differences from the Python script
- A JavaScript gradient-boosted tree model replaces CatBoost, so scores and predictions will differ.
- The hyperparameter search and the LightGBM/XGBoost stacking are not included. Change settings in the page instead.
- Engineered features are used in the final model.

Do not commit the competition CSV files to a public repository unless its rules allow it.
