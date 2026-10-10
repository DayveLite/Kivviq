from setuptools import setup, find_packages

# Read version from VERSION file at root
import os

version = "0.1.0"
version_file = os.path.join(
    os.path.dirname(__file__), "..", "VERSION"
)
if os.path.exists(version_file):
    with open(version_file) as f:
        version = f.read().strip()

# Read long description from README
readme_path = os.path.join(os.path.dirname(__file__), "README.md")
long_description = ""
if os.path.exists(readme_path):
    with open(readme_path, encoding="utf-8") as f:
        long_description = f.read()

setup(
    name="kivviq",
    version=version,
    description="Execution observability for AI agents",
    long_description=long_description,
    long_description_content_type="text/markdown",
    author="Founder",
    author_email="your@email.com",
    url="https://github.com/yourusername/kivviq",
    packages=find_packages(),
    python_requires=">=3.9",
    install_requires=[
        "requests>=2.31.0",
        "python-dotenv>=1.0.0",
    ],
    extras_require={
        # pip install kivviq[openai]
        "openai": [
            "openai>=1.0.0",
        ],
        # pip install kivviq[dev]
        "dev": [
            "pytest>=7.4.0",
            "pytest-cov>=4.1.0",
            "openai>=1.0.0",
        ],
    },
    classifiers=[
        "Development Status :: 3 - Alpha",
        "Intended Audience :: Developers",
        "License :: OSI Approved :: MIT License",
        "Programming Language :: Python :: 3.9",
        "Programming Language :: Python :: 3.10",
        "Programming Language :: Python :: 3.11",
        "Programming Language :: Python :: 3.12",
        "Topic :: Software Development :: Libraries :: Python Modules",
        "Topic :: System :: Monitoring",
    ],
    keywords=[
        "ai", "agents", "observability", "tracing",
        "openai", "langchain", "llm", "debugging"
    ],
)