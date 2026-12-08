# Ogbo mobile plan choices

Ogbo, E., Brown, T., Gant, J., Davis, A., & Sicker, D. (2019). *Data for: The Impact of Access to Over-the-top Services on Preferences for Mobile Services: A Conjoint Analysis of Mobile Users in Nigeria* (version 1). [Mendeley Data](https://doi.org/10.17632/z83t75xm22.1). [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

`ogbo_mobile_plan_choices.csv` is derived from version 4.0 of the [Item Response Warehouse export](https://itemresponsewarehouse.org/tables/ogbo_2021_mobile_plans_ng/). It preserves all 10,796 alternative rows and only the columns used by the trainer. Participant identifiers group tasks for the train/test split. The trainer represents a task with two unchosen plans as an opt-out and excludes the fixed attention-check tasks.

The study collects stated choices in Nigeria. Sabbaq uses the fitted model as an additional input to its browsing-based ranking.

Reproduce the models from the repository root with Python, NumPy, and XGBoost 3.4.1.

```sh
python training/train_telecom_choices.py training/data/ogbo_mobile_plan_choices.csv --output src/data/telecom-choice-ranker.json --native-model training/ogbo-xgboost-ranker.json
```
