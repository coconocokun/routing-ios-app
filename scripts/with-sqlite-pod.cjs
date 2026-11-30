const { CodeGenerator, withPodfile } = require("expo/config-plugins");

function configurePodfile(contents) {
  return CodeGenerator.mergeContents({
    tag: "walking-study:expo-sqlite",
    src: contents,
    anchor: /post_install do \|installer\|/,
    offset: 1,
    comment: "#",
    newSrc: `    # Xcode's explicit module build can miss the vendored SQLite header's stdarg dependency.
    sqlite = installer.pods_project.targets.find { |target| target.name == 'ExpoSQLite' }
    sqlite&.build_configurations&.each do |configuration|
      configuration.build_settings['SWIFT_ENABLE_EXPLICIT_MODULES'] = 'NO'
    end`,
  }).contents;
}

module.exports = (config) => withPodfile(config, (mod) => {
  mod.modResults.contents = configurePodfile(mod.modResults.contents);
  return mod;
});
module.exports.configurePodfile = configurePodfile;
