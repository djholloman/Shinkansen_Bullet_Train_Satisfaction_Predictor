# Shinkansen Bullet Train Satisfaction Predictor

Predicts whether a Shinkansen (bullet train) passenger was satisfied with their trip, using travel details and survey ratings. It is a binary classification project with two versions: a CatBoost pipeline in Python and a static web app that trains a model in your browser.

**Best result: 95.74% mean accuracy** in 5-fold stratified cross-validation with CatBoost.

## The data

| | Train | Test |
|---|---|---|
| Passengers | 94,379 | 35,602 |

Each passenger has two files, joined on `ID`:

- **Travel data:** gender, customer type, age, type of travel, travel class, distance, and departure and arrival delays.
- **Survey data:** ratings of seat comfort, catering, Wi-Fi, entertainment, legroom, cleanliness, boarding and other services, plus seat class and platform location.

The target, `Overall_Experience`, is 1 (satisfied) or 0 (not satisfied). About 54.7% of training passengers are satisfied.

## Approach

1. Merge the travel and survey files and keep the 23 features shared by train and test.
2. Fill missing numbers with the training median and missing categories with `Missing`.
3. Train a CatBoost baseline with 5-fold stratified cross-validation.
4. Compare eight hyperparameter configurations.
5. Retrain the best configuration on all training data and predict the test set.

| Model | Mean CV accuracy |
|---|---|
| CatBoost baseline (up to 1,200 trees, depth 8) | 95.74% |
| Best of the search (up to 1,600 trees, depth 8) | 95.71% |

The search did not improve on the baseline. The submission uses the best search configuration.

Each fold's validation data is also used for early stopping, so these scores may be slightly optimistic.

### Experiments not in the final submission

- **Feature engineering:** ordinal ratings, delay features, differences between ratings, and summary scores. A model is trained on them but has not been scored.
- **Stacking:** a CatBoost, LightGBM and XGBoost ensemble. This section is unfinished and stops with an indentation error.

## Run the web app

The app loads the data in `sample/` by default, or you can choose your own four CSV files. Training happens in your browser, and your files are not uploaded.

```bash
git clone https://github.com/djholloman/Shinkansen_Bullet_Train_Satisfaction_Predictor.git
cd Shinkansen_Bullet_Train_Satisfaction_Predictor
python -m http.server
```

Open <http://localhost:8000> and select **Train and predict**. You can adjust the number of trees, learning rate, depth and folds, then download `submission.csv`.

The web app uses its own JavaScript gradient-boosted trees instead of CatBoost, and includes the engineered features. Its scores and predictions will differ from the Python results.

## Run the Python version

The code was written for Google Colab.

1. Open `shinkansen.ipynb` in Colab.
2. Upload the four CSV files to Google Drive.
3. Set `BASE_PATH` and the four file names in the first cell to match your files.
4. Run the cells in order, skipping the stacking cell (Phase 4).

Cross-validation and the search take a long time: one fold can take several minutes.

`shinkansen.py` is an export of the notebook. It contains Colab commands and the unfinished stacking code, so it will not run with `python shinkansen.py`.

## Files

| File | Contents |
|---|---|
| `shinkansen.ipynb` | Main notebook with outputs |
| `shinkansen.py` | Script export of the notebook |
| `shinkansen.html` | HTML export of the notebook |
| `index.html`, `app.js`, `worker.js` | Web app |
| `sample/` | Training and test CSV files |

## Author

Daniel ([@djholloman](https://github.com/djholloman))
